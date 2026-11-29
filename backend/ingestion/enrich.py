"""Enrichment pass: fetch extra OpenAlex fields for papers already imported.

Run from the backend/ directory:

    .venv\\Scripts\\python.exe -m ingestion.enrich
    .venv\\Scripts\\python.exe -m ingestion.enrich --limit 300

For every non-stub paper it updates the open-access links and venue on the
paper, replaces the paper's per-year citation history, and records each
author's affiliation. It is idempotent (safe to re-run), polite (a short delay
between batches and the configured mailto), and resilient (the client retries
HTTP 429/5xx with backoff, ids OpenAlex does not know are skipped, and a batch
that still fails after retries is logged and skipped rather than aborting the
run).

counts_by_year and authorship institutions arrive with each work record, so no
extra per-author requests are made. OpenAlex does not expose an author's total
works_count on the dehydrated author object inside a work, so authors.works_count
is left NULL by this pass (the column exists for a future author-level import).
"""
from __future__ import annotations

import argparse
import time

import httpx

from app.config import settings
from app.db import get_connection

from .openalex_client import ENRICH_FIELDS, OpenAlexClient, parse_enrichment

BATCH_SIZE = 50


# --- schema applier -------------------------------------------------------

def _existing_columns(cur, table: str) -> set[str]:
    cur.execute(
        """SELECT COLUMN_NAME FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s""",
        (table,),
    )
    return {row[0] for row in cur.fetchall()}


def ensure_schema(conn) -> None:
    """Apply db/enrichment.sql idempotently, adding only what is missing.

    MySQL 8 lacks ADD COLUMN IF NOT EXISTS, so each column is guarded by an
    information_schema check. The table uses CREATE TABLE IF NOT EXISTS.
    """
    cur = conn.cursor()
    try:
        paper_cols = _existing_columns(cur, "papers")
        paper_adds = {
            "oa_url": "ADD COLUMN oa_url VARCHAR(1000) NULL",
            "pdf_url": "ADD COLUMN pdf_url VARCHAR(1000) NULL",
            "is_oa": "ADD COLUMN is_oa BOOLEAN NULL",
            "venue": "ADD COLUMN venue VARCHAR(500) NULL",
        }
        missing = [clause for col, clause in paper_adds.items() if col not in paper_cols]
        if missing:
            cur.execute("ALTER TABLE papers " + ", ".join(missing))

        cur.execute(
            """CREATE TABLE IF NOT EXISTS paper_citation_history (
                   paper_id        VARCHAR(20)  NOT NULL,
                   year            SMALLINT     NOT NULL,
                   cited_by_count  INT          NOT NULL,
                   PRIMARY KEY (paper_id, year),
                   CONSTRAINT fk_cith_paper FOREIGN KEY (paper_id)
                       REFERENCES papers(paper_id) ON DELETE CASCADE
               ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"""
        )

        author_cols = _existing_columns(cur, "authors")
        author_adds = {
            "affiliation": "ADD COLUMN affiliation VARCHAR(500) NULL",
            "works_count": "ADD COLUMN works_count INT NULL",
        }
        missing = [clause for col, clause in author_adds.items() if col not in author_cols]
        if missing:
            cur.execute("ALTER TABLE authors " + ", ".join(missing))

        conn.commit()
    finally:
        cur.close()


# --- enrichment -----------------------------------------------------------

class Enricher:
    def __init__(self, conn, delay: float = 0.1) -> None:
        self.conn = conn
        self.delay = delay
        self.stats = {
            "papers_updated": 0,
            "history_rows": 0,
            "authors_updated": 0,
            "works_missing": 0,
            "batches_failed": 0,
        }
        self._authors_done: set[str] = set()

    def non_stub_ids(self) -> list[str]:
        cur = self.conn.cursor()
        try:
            cur.execute("SELECT paper_id FROM papers WHERE is_stub = 0 ORDER BY paper_id")
            return [row[0] for row in cur.fetchall()]
        finally:
            cur.close()

    def _apply_work(self, cur, data: dict) -> None:
        pid = data["paper_id"]
        if not pid:
            return

        cur.execute(
            """UPDATE papers
               SET oa_url = %s, pdf_url = %s, is_oa = %s, venue = %s
               WHERE paper_id = %s""",
            (data["oa_url"], data["pdf_url"], data["is_oa"], data["venue"], pid),
        )
        self.stats["papers_updated"] += 1

        # Replace the full citation-history series for this paper so that a
        # re-run reflects exactly what OpenAlex currently reports.
        cur.execute("DELETE FROM paper_citation_history WHERE paper_id = %s", (pid,))
        rows = [
            (pid, point["year"], point["cited_by_count"])
            for point in data["counts_by_year"]
        ]
        if rows:
            cur.executemany(
                """INSERT INTO paper_citation_history (paper_id, year, cited_by_count)
                   VALUES (%s, %s, %s)""",
                rows,
            )
            self.stats["history_rows"] += len(rows)

        # Set each author's affiliation once (first institution seen wins), only
        # for authors already in our database; unknown ids match no rows.
        for author_id, affiliation in data["author_affiliations"]:
            if author_id in self._authors_done:
                continue
            cur.execute(
                "UPDATE authors SET affiliation = %s WHERE author_id = %s",
                (affiliation, author_id),
            )
            if cur.rowcount > 0:
                self.stats["authors_updated"] += 1
            self._authors_done.add(author_id)

    def enrich_batch(self, works: list[dict]) -> None:
        cur = self.conn.cursor()
        try:
            for work in works:
                self._apply_work(cur, parse_enrichment(work))
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise
        finally:
            cur.close()


def run_enrichment(
    limit: int | None = None,
    delay: float = 0.1,
    mailto: str | None = None,
    verbose: bool = True,
) -> dict:
    """Enrich non-stub papers in batches and return process statistics."""
    client = OpenAlexClient(mailto=mailto)
    try:
        with get_connection() as conn:
            ensure_schema(conn)
            enricher = Enricher(conn, delay=delay)

            ids = enricher.non_stub_ids()
            if limit is not None:
                ids = ids[:limit]
            total = len(ids)
            if verbose:
                print(f"[enrich] {total} non-stub papers to enrich")

            processed = 0
            for start in range(0, total, BATCH_SIZE):
                batch = ids[start : start + BATCH_SIZE]
                try:
                    works = list(
                        client.fetch_works_by_ids(
                            batch, batch_size=BATCH_SIZE, select=ENRICH_FIELDS
                        )
                    )
                except (httpx.HTTPError, RuntimeError) as err:
                    enricher.stats["batches_failed"] += 1
                    if verbose:
                        print(f"[enrich] batch at offset {start} failed, skipping: {err}")
                    continue

                enricher.enrich_batch(works)
                enricher.stats["works_missing"] += len(batch) - len(works)
                processed += len(batch)
                if verbose:
                    print(
                        f"[enrich] {processed}/{total} papers processed "
                        f"({len(works)} works returned this batch)"
                    )
                time.sleep(delay)

            stats = dict(enricher.stats)
            if verbose:
                print("[enrich] done:", stats)
            return stats
    finally:
        client.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Enrich imported OpenAlex papers with open-access links, "
        "venue, per-year citation history, and author affiliations.",
    )
    parser.add_argument(
        "--limit", type=int, default=None,
        help="enrich at most this many non-stub papers (default: all)",
    )
    parser.add_argument(
        "--delay", type=float, default=0.1,
        help="seconds to pause between batches (politeness)",
    )
    parser.add_argument(
        "--mailto", default=None,
        help="contact email for OpenAlex's faster polite pool "
             "(defaults to settings.openalex_mailto)",
    )
    args = parser.parse_args()

    mailto = args.mailto if args.mailto is not None else (settings.openalex_mailto or None)
    stats = run_enrichment(limit=args.limit, delay=args.delay, mailto=mailto)
    print("Enrichment complete:", stats)


if __name__ == "__main__":
    main()

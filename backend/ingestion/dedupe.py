"""Merge duplicate paper records that share an identical title.

OpenAlex sometimes stores a preprint and the published version of the same work as
separate records; they surface as rows with the same title. For each such group this
keeps the most-cited record, repoints every citation edge from the duplicates onto
it, and deletes the duplicates (their authors, topics, and derived rows cascade).

Run from backend/:
    python -m ingestion.dedupe --dry-run
    python -m ingestion.dedupe
"""
from __future__ import annotations

import argparse

from app.db import fetch_all, get_connection


def find_duplicate_groups() -> list[tuple[str, list[str]]]:
    """Groups of non-stub papers sharing a title: (keeper, [duplicates])."""
    rows = fetch_all(
        """SELECT GROUP_CONCAT(paper_id ORDER BY cited_by_count DESC, paper_id) AS ids
           FROM papers
           WHERE is_stub = 0 AND title IS NOT NULL AND title <> ''
           GROUP BY title
           HAVING COUNT(*) > 1"""
    )
    groups = []
    for row in rows:
        ids = row["ids"].split(",")
        groups.append((ids[0], ids[1:]))
    return groups


def dedupe(dry_run: bool = False) -> tuple[int, int]:
    groups = find_duplicate_groups()
    removed = 0
    with get_connection() as conn:
        cur = conn.cursor()
        for keeper, duplicates in groups:
            for dup in duplicates:
                if not dry_run:
                    # Repoint edges onto the keeper; IGNORE drops rows that would
                    # duplicate an existing edge or create a self-citation.
                    cur.execute(
                        "UPDATE IGNORE citations SET cited_paper_id = %s WHERE cited_paper_id = %s",
                        (keeper, dup),
                    )
                    cur.execute(
                        "UPDATE IGNORE citations SET citing_paper_id = %s WHERE citing_paper_id = %s",
                        (keeper, dup),
                    )
                    cur.execute("DELETE FROM papers WHERE paper_id = %s", (dup,))
                removed += 1
        if not dry_run:
            conn.commit()
        cur.close()
    return len(groups), removed


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Merge duplicate paper records that share a title."
    )
    parser.add_argument("--dry-run", action="store_true", help="report without changing data")
    args = parser.parse_args()
    groups, removed = dedupe(args.dry_run)
    prefix = "[dry-run] " if args.dry_run else ""
    verb = "to remove" if args.dry_run else "removed"
    print(f"{prefix}duplicate-title groups: {groups}; records {verb}: {removed}")


if __name__ == "__main__":
    main()

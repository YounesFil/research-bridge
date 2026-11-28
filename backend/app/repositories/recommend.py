"""Read queries backing the recommendation and reading-path services.

Each candidate signal is gathered with a single grouped query so the scoring
and ordering can run in Python. Every query accepts a set of seed papers, which
lets the paper and collection endpoints share one code path: a single paper is
just a one-element seed set, a collection is its member papers.
"""
from __future__ import annotations

from app.db import fetch_all, fetch_one

_SUMMARY_COLS = "p.paper_id, p.title, p.publication_year, p.cited_by_count, p.is_stub"


def _placeholders(values: list) -> str:
    return ",".join(["%s"] * len(values))


# --- existence checks -----------------------------------------------------

def paper_exists(paper_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM papers WHERE paper_id = %s", (paper_id,)) is not None


def collection_exists(collection_id: int) -> bool:
    return (
        fetch_one(
            "SELECT 1 AS x FROM collections WHERE collection_id = %s", (collection_id,)
        )
        is not None
    )


def collection_paper_ids(collection_id: int) -> list[str]:
    rows = fetch_all(
        "SELECT paper_id FROM collection_papers WHERE collection_id = %s",
        (collection_id,),
    )
    return [r["paper_id"] for r in rows]


# --- candidate signals ----------------------------------------------------

def co_citation_counts(seeds: list[str]) -> dict[str, int]:
    """Candidates co-cited with the seeds.

    For each candidate X the count is the number of (seed, citing paper) pairs
    where the citing paper cites both the seed and X. For one seed that is the
    number of papers co-citing seed and X; for a collection it sums across
    members.
    """
    if not seeds:
        return {}
    ph = _placeholders(seeds)
    rows = fetch_all(
        f"""SELECT b.cited_paper_id AS candidate, COUNT(*) AS c
            FROM citations a
            JOIN citations b ON a.citing_paper_id = b.citing_paper_id
            JOIN papers p ON p.paper_id = b.cited_paper_id
            WHERE a.cited_paper_id IN ({ph})
              AND p.is_stub = 0
              AND b.cited_paper_id NOT IN ({ph})
            GROUP BY b.cited_paper_id""",
        tuple(seeds + seeds),
    )
    return {r["candidate"]: r["c"] for r in rows}


def shared_reference_counts(seeds: list[str]) -> dict[str, int]:
    """Bibliographic coupling: candidates that share references with the seeds.

    For each candidate X the count is the number of references X shares with a
    seed, summed over seeds.
    """
    if not seeds:
        return {}
    ph = _placeholders(seeds)
    rows = fetch_all(
        f"""SELECT b.citing_paper_id AS candidate, COUNT(*) AS c
            FROM citations a
            JOIN citations b ON a.cited_paper_id = b.cited_paper_id
            JOIN papers p ON p.paper_id = b.citing_paper_id
            WHERE a.citing_paper_id IN ({ph})
              AND p.is_stub = 0
              AND b.citing_paper_id NOT IN ({ph})
            GROUP BY b.citing_paper_id""",
        tuple(seeds + seeds),
    )
    return {r["candidate"]: r["c"] for r in rows}


def topic_overlap_counts(seeds: list[str]) -> dict[str, int]:
    """Candidates sharing topics with the seeds, counted per shared assignment."""
    if not seeds:
        return {}
    ph = _placeholders(seeds)
    rows = fetch_all(
        f"""SELECT pt2.paper_id AS candidate, COUNT(*) AS c
            FROM paper_topics pt1
            JOIN paper_topics pt2 ON pt1.topic_id = pt2.topic_id
            JOIN papers p ON p.paper_id = pt2.paper_id
            WHERE pt1.paper_id IN ({ph})
              AND p.is_stub = 0
              AND pt2.paper_id NOT IN ({ph})
            GROUP BY pt2.paper_id""",
        tuple(seeds + seeds),
    )
    return {r["candidate"]: r["c"] for r in rows}


def direct_counts(seeds: list[str]) -> dict[str, int]:
    """Candidates directly adjacent to the seeds in the citation graph.

    A candidate is direct when it is a reference or a citer of a seed. The count
    is the number of distinct seeds it is adjacent to (so it is 0 or 1 for a
    single seed, and sums across a collection).
    """
    if not seeds:
        return {}
    ph = _placeholders(seeds)
    rows = fetch_all(
        f"""SELECT d.candidate AS candidate, COUNT(DISTINCT d.seed) AS c
            FROM (
                SELECT cited_paper_id AS candidate, citing_paper_id AS seed
                FROM citations WHERE citing_paper_id IN ({ph})
                UNION
                SELECT citing_paper_id AS candidate, cited_paper_id AS seed
                FROM citations WHERE cited_paper_id IN ({ph})
            ) d
            JOIN papers p ON p.paper_id = d.candidate
            WHERE p.is_stub = 0
              AND d.candidate NOT IN ({ph})
            GROUP BY d.candidate""",
        tuple(seeds + seeds + seeds),
    )
    return {r["candidate"]: r["c"] for r in rows}


# --- row fetches ----------------------------------------------------------

def cited_by_counts(paper_ids: list[str]) -> dict[str, int]:
    """Citation counts for tie-breaking, keyed by paper id."""
    if not paper_ids:
        return {}
    ph = _placeholders(paper_ids)
    rows = fetch_all(
        f"SELECT paper_id, cited_by_count FROM papers WHERE paper_id IN ({ph})",
        tuple(paper_ids),
    )
    return {r["paper_id"]: r["cited_by_count"] or 0 for r in rows}


def summary_rows(paper_ids: list[str]) -> dict[str, dict]:
    """Summary columns for the given papers, keyed by paper id."""
    if not paper_ids:
        return {}
    ph = _placeholders(paper_ids)
    rows = fetch_all(
        f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id IN ({ph})",
        tuple(paper_ids),
    )
    return {r["paper_id"]: r for r in rows}


# --- reading path ---------------------------------------------------------

def paper_summary_row(paper_id: str) -> dict | None:
    return fetch_one(
        f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id = %s", (paper_id,)
    )


def in_dataset_references(paper_id: str) -> list[dict]:
    """Non-stub references of a paper, most cited first."""
    return fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM citations c JOIN papers p ON p.paper_id = c.cited_paper_id
            WHERE c.citing_paper_id = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC, p.paper_id""",
        (paper_id,),
    )


def references_of(paper_ids: list[str]) -> list[dict]:
    """Non-stub references of any of the given papers (one citation hop out)."""
    if not paper_ids:
        return []
    ph = _placeholders(paper_ids)
    return fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM citations c JOIN papers p ON p.paper_id = c.cited_paper_id
            WHERE c.citing_paper_id IN ({ph}) AND p.is_stub = 0""",
        tuple(paper_ids),
    )


def internal_edges(paper_ids: list[str]) -> list[tuple[str, str]]:
    """Citation edges (citing, cited) with both endpoints inside the given set."""
    if len(paper_ids) < 2:
        return []
    ph = _placeholders(paper_ids)
    rows = fetch_all(
        f"""SELECT citing_paper_id, cited_paper_id FROM citations
            WHERE citing_paper_id IN ({ph}) AND cited_paper_id IN ({ph})""",
        tuple(paper_ids + paper_ids),
    )
    return [(r["citing_paper_id"], r["cited_paper_id"]) for r in rows]

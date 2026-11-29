"""Precompute PageRank influence over the citation graph.

Run from the backend/ directory:

    python -m graphml.build

It loads every citation edge into a directed graph (an edge points from the
citing paper to the paper it cites), runs PageRank, and writes one row per
non-stub paper into paper_pagerank with its score and dense rank. Stubs take
part in the graph structure - they are cited by imported papers - but only
fully imported papers get a stored rank, since those are what the API surfaces.

PageRank is computed over the whole graph (stubs included) so that influence
flowing through a stub into the papers it points at is still counted; the stub
rows are dropped only when writing the ranking.
"""
from __future__ import annotations

import networkx as nx

from app.db import fetch_all, get_connection

# Damping factor. 0.85 is the value from the original PageRank paper and the
# networkx default; stated explicitly here because it is a modelling choice.
ALPHA = 0.85


def _load_graph() -> nx.DiGraph:
    """Build a directed citation graph: an edge citing -> cited."""
    edges = fetch_all("SELECT citing_paper_id, cited_paper_id FROM citations")
    graph = nx.DiGraph()
    graph.add_edges_from(
        (row["citing_paper_id"], row["cited_paper_id"]) for row in edges
    )
    return graph


def _non_stub_ids() -> set[str]:
    rows = fetch_all("SELECT paper_id FROM papers WHERE is_stub = 0")
    return {row["paper_id"] for row in rows}


def _store(ranking: list[tuple[str, float, int]]) -> None:
    """Upsert (paper_id, score, rank_position) rows into paper_pagerank."""
    with get_connection() as conn:
        cur = conn.cursor()
        try:
            cur.executemany(
                """INSERT INTO paper_pagerank (paper_id, score, rank_position)
                   VALUES (%s, %s, %s)
                   ON DUPLICATE KEY UPDATE
                       score = VALUES(score),
                       rank_position = VALUES(rank_position)""",
                ranking,
            )
            conn.commit()
        finally:
            cur.close()


def build() -> None:
    graph = _load_graph()
    print(
        f"Loaded citation graph: {graph.number_of_nodes()} nodes, "
        f"{graph.number_of_edges()} edges."
    )

    scores = nx.pagerank(graph, alpha=ALPHA)
    keep = _non_stub_ids()

    # Rank non-stub papers by PageRank descending; the paper id breaks ties so
    # the ordering (and therefore rank_position) is deterministic across runs.
    ranked_ids = sorted(
        (pid for pid in scores if pid in keep),
        key=lambda pid: (-scores[pid], pid),
    )
    ranking = [
        (pid, float(scores[pid]), position)
        for position, pid in enumerate(ranked_ids, start=1)
    ]

    _store(ranking)
    print(f"Stored PageRank for {len(ranking)} non-stub papers (alpha={ALPHA}).")

    # Sanity check: the most influential papers should be recognisable, highly
    # cited work rather than obscure stubs.
    top_ids = ranked_ids[:10]
    titles = _titles_for(top_ids)
    print("Top 10 by PageRank:")
    for position, pid in enumerate(top_ids, start=1):
        title = titles.get(pid) or "(untitled)"
        if len(title) > 70:
            title = title[:67] + "..."
        print(f"  {position:>2}. {scores[pid]:.6f}  {pid}  {title}")


def _titles_for(paper_ids: list[str]) -> dict[str, str | None]:
    if not paper_ids:
        return {}
    placeholders = ",".join(["%s"] * len(paper_ids))
    rows = fetch_all(
        f"SELECT paper_id, title FROM papers WHERE paper_id IN ({placeholders})",
        tuple(paper_ids),
    )
    return {row["paper_id"]: row["title"] for row in rows}


if __name__ == "__main__":
    build()

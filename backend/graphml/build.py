"""Recompute PageRank over the citation graph.

Run from the backend/ directory:

    python -m graphml.build

The algorithm itself is the stored procedure sp_compute_pagerank in
db/routines.sql (the event ev_refresh_pagerank also runs it once a week).
This script just calls it and prints the top 10 as a sanity check.
"""
from __future__ import annotations

from app.db import fetch_all, get_connection

ITERATIONS = 50


def build() -> None:
    with get_connection() as conn:
        cur = conn.cursor()
        try:
            cur.callproc("sp_compute_pagerank", (ITERATIONS,))
            conn.commit()
        finally:
            cur.close()

    top = fetch_all(
        """SELECT i.rank_position, i.score, p.paper_id, p.title
           FROM v_paper_influence i JOIN papers p ON p.paper_id = i.paper_id
           ORDER BY i.rank_position LIMIT 10"""
    )
    print(f"PageRank done ({ITERATIONS} iterations). Top 10:")
    for row in top:
        title = (row["title"] or "(untitled)")[:70]
        print(f"  {row['rank_position']:>2}. {row['score']:.6f}  {row['paper_id']}  {title}")


if __name__ == "__main__":
    build()

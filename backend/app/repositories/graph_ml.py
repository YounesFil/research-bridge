"""Graph-intelligence read queries: link prediction and PageRank influence.

Two features sit on top of the citation graph:

  * Suggested citations - link prediction for a target paper T. Over the graph
    treated as undirected, candidates are the papers two hops from T (neighbours
    of T's neighbours that T is not already connected to). Each candidate is
    scored with the Adamic-Adar index, which rewards sharing *selective* common
    neighbours: a shared neighbour of low degree is strong evidence of a link,
    a shared hub says little. Scoring runs in Python; the adjacency it needs is
    pulled with a few bounded, parameterized queries.

  * Influential papers - read from the v_paper_influence view (PageRank
    scores from the sp_compute_pagerank procedure, ranked with ROW_NUMBER).

Fan-out caps keep suggested_citations under a second for high-degree survey
papers; see _MAX_SEEDS and _MAX_CANDIDATES below.
"""
from __future__ import annotations

import math

from pydantic import BaseModel

from app.db import fetch_all, fetch_one
from app.models import PaperSummary
from app.repositories.papers import summaries_for_rows

_SUMMARY_COLS = "p.paper_id, p.title, p.publication_year, p.cited_by_count, p.is_stub"

# Fan-out bounds for link prediction. A survey paper can neighbour hundreds of
# papers, each of which can itself be a hub; expanding all of them is both slow
# and uninformative. We expand at most _MAX_SEEDS of T's neighbours, preferring
# the lowest-degree ones (they carry the strongest Adamic-Adar signal and are
# cheapest to expand), and score at most _MAX_CANDIDATES candidates before
# taking the top `limit`.
_MAX_SEEDS = 300
_MAX_CANDIDATES = 1000


# --- response models ------------------------------------------------------

class Suggestion(PaperSummary):
    score: float
    common_neighbors: int


class PageRankItem(PaperSummary):
    pagerank: float
    rank: int


# --- existence check ------------------------------------------------------

def paper_exists(paper_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM papers WHERE paper_id = %s", (paper_id,)) is not None


# --- adjacency helpers ----------------------------------------------------

def _placeholders(values: list) -> str:
    return ",".join(["%s"] * len(values))


def _target_neighbors(paper_id: str) -> tuple[set[str], set[str]]:
    """Return (N(T), references of T) for the undirected citation graph.

    N(T) is every paper adjacent to T in either direction - the papers T cites
    and the papers that cite T. The references are returned separately so the
    candidate filter can exclude papers T already cites explicitly.
    """
    refs = fetch_all(
        "SELECT cited_paper_id AS nb FROM citations WHERE citing_paper_id = %s",
        (paper_id,),
    )
    citers = fetch_all(
        "SELECT citing_paper_id AS nb FROM citations WHERE cited_paper_id = %s",
        (paper_id,),
    )
    reference_ids = {row["nb"] for row in refs}
    neighbors = reference_ids | {row["nb"] for row in citers}
    return neighbors, reference_ids


def _degrees(ids: set[str]) -> dict[str, int]:
    """Undirected degree (number of incident citation edges) for each id."""
    if not ids:
        return {}
    id_list = list(ids)
    ph = _placeholders(id_list)
    rows = fetch_all(
        f"""SELECT z, SUM(cnt) AS deg FROM (
                SELECT citing_paper_id AS z, COUNT(*) AS cnt FROM citations
                WHERE citing_paper_id IN ({ph}) GROUP BY citing_paper_id
                UNION ALL
                SELECT cited_paper_id AS z, COUNT(*) AS cnt FROM citations
                WHERE cited_paper_id IN ({ph}) GROUP BY cited_paper_id
            ) t GROUP BY z""",
        tuple(id_list + id_list),
    )
    return {row["z"]: int(row["deg"]) for row in rows}


def _adjacency(seeds: list[str]) -> dict[str, set[str]]:
    """Complete undirected neighbour set for each seed.

    Every citation edge with a seed at either end is fetched, so the neighbour
    set built for a seed is its full adjacency (and therefore its true degree).
    Candidates reached this way get only the edges that run back to a seed,
    which is all the Adamic-Adar sum needs.
    """
    if not seeds:
        return {}
    ph = _placeholders(seeds)
    rows = fetch_all(
        f"""SELECT citing_paper_id AS a, cited_paper_id AS b FROM citations
            WHERE citing_paper_id IN ({ph})
            UNION
            SELECT citing_paper_id AS a, cited_paper_id AS b FROM citations
            WHERE cited_paper_id IN ({ph})""",
        tuple(seeds + seeds),
    )
    seed_set = set(seeds)
    adj: dict[str, set[str]] = {s: set() for s in seeds}
    for row in rows:
        a, b = row["a"], row["b"]
        if a in seed_set:
            adj[a].add(b)
        if b in seed_set:
            adj[b].add(a)
    return adj


def _summary_rows(ids: list[str]) -> dict[str, dict]:
    if not ids:
        return {}
    ph = _placeholders(ids)
    rows = fetch_all(
        f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id IN ({ph})",
        tuple(ids),
    )
    return {row["paper_id"]: row for row in rows}


# --- link prediction ------------------------------------------------------

def suggested_citations(paper_id: str, limit: int) -> list[Suggestion]:
    """Adamic-Adar link-prediction suggestions for `paper_id`.

    For target T with undirected neighbour set N(T), a candidate c is a paper
    adjacent to some n in N(T) but not itself in N(T) (nor T, nor a stub, nor
    already cited by T). Its score is the Adamic-Adar index

        score(c) = sum over z in N(T) & N(c) of 1 / log(degree(z))

    skipping any common neighbour of degree <= 1, and common_neighbors is the
    size of that intersection. Top `limit` by score, ties broken by citation
    count.
    """
    neighbors, references = _target_neighbors(paper_id)
    if not neighbors:
        return []

    # Fan-out cap: expand at most _MAX_SEEDS neighbours, preferring low-degree
    # ones. Their degrees are only needed to choose the subset, so we pay for
    # the degree query only when the target actually exceeds the cap.
    if len(neighbors) > _MAX_SEEDS:
        degree = _degrees(neighbors)
        seeds = sorted(neighbors, key=lambda z: (degree.get(z, 0), z))[:_MAX_SEEDS]
    else:
        seeds = list(neighbors)

    adj = _adjacency(seeds)

    # Accumulate Adamic-Adar weight and the raw common-neighbour count for every
    # candidate reached through a common neighbour z.
    score: dict[str, float] = {}
    common: dict[str, int] = {}
    excluded = neighbors | references | {paper_id}
    for z in seeds:
        neighbors_z = adj.get(z, set())
        degree_z = len(neighbors_z)
        weight = 1.0 / math.log(degree_z) if degree_z > 1 else 0.0
        for c in neighbors_z:
            if c in excluded:
                continue
            common[c] = common.get(c, 0) + 1
            score[c] = score.get(c, 0.0) + weight
    if not score:
        return []

    # Cap the candidate set before touching the papers table, then fetch rows
    # to drop stubs and get citation counts for the tie-break.
    ranked = sorted(score, key=lambda c: (-score[c], -common[c], c))[:_MAX_CANDIDATES]
    rows = _summary_rows(ranked)

    ordered = sorted(
        (c for c in ranked if c in rows and not rows[c]["is_stub"]),
        key=lambda c: (-score[c], -(rows[c]["cited_by_count"] or 0), c),
    )[:limit]

    summaries = summaries_for_rows([rows[c] for c in ordered])
    return [
        Suggestion(
            **summary.model_dump(),
            score=round(score[summary.paper_id], 6),
            common_neighbors=common[summary.paper_id],
        )
        for summary in summaries
    ]


# --- PageRank influence ---------------------------------------------------

def influential(limit: int) -> list[PageRankItem]:
    """Most influential papers by precomputed PageRank, most influential first."""
    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}, pr.score AS pagerank, pr.rank_position AS rank_position
            FROM v_paper_influence pr
            JOIN papers p ON p.paper_id = pr.paper_id
            ORDER BY pr.rank_position
            LIMIT %s""",
        (limit,),
    )
    by_id = {row["paper_id"]: row for row in rows}
    summaries = summaries_for_rows(rows)
    return [
        PageRankItem(
            **summary.model_dump(),
            pagerank=by_id[summary.paper_id]["pagerank"],
            rank=by_id[summary.paper_id]["rank_position"],
        )
        for summary in summaries
    ]

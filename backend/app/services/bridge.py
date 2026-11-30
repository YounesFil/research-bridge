"""The Bridge Finder.

Given two papers it looks for how they connect:
  * the shortest citation path between them (breadth-first search done by the
    stored procedure sp_shortest_citation_path, citations treated as undirected
    while searching but drawn in their real direction), bounded by max hops;
  * shared references (papers both of them cite - bibliographic coupling);
  * co-citations (papers that cite both of them).

Everything is returned as summaries plus a graph payload ready for the frontend.
"""
from __future__ import annotations

from app.db import call_proc, fetch_all, fetch_one
from app.models import BridgeOut, GraphEdge, GraphNode, GraphOut, PaperSummary
from app.repositories.papers import summaries_for_rows

_SUMMARY_COLS = "p.paper_id, p.title, p.publication_year, p.cited_by_count, p.is_stub"


# --- graph traversal ------------------------------------------------------

def _shortest_path(source: str, target: str, max_edges: int) -> list[dict]:
    """Rows (step, paper_id, parent_id, parent_cites_child) from source to target.

    The BFS runs inside MySQL (sp_shortest_citation_path in db/routines.sql).
    Empty list = no path within max_edges hops.
    """
    return call_proc("sp_shortest_citation_path", (source, target, max_edges))


# --- coupling queries -----------------------------------------------------

def _shared_references(source: str, target: str, limit: int) -> list[PaperSummary]:
    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM citations a
            JOIN citations b ON a.cited_paper_id = b.cited_paper_id
            JOIN papers p ON p.paper_id = a.cited_paper_id
            WHERE a.citing_paper_id = %s AND b.citing_paper_id = %s
            ORDER BY p.cited_by_count DESC LIMIT %s""",
        (source, target, limit),
    )
    return summaries_for_rows(rows)


def _co_citations(source: str, target: str, limit: int) -> list[PaperSummary]:
    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM citations a
            JOIN citations b ON a.citing_paper_id = b.citing_paper_id
            JOIN papers p ON p.paper_id = a.citing_paper_id
            WHERE a.cited_paper_id = %s AND b.cited_paper_id = %s
            ORDER BY p.cited_by_count DESC LIMIT %s""",
        (source, target, limit),
    )
    return summaries_for_rows(rows)


# --- helpers --------------------------------------------------------------

def _rows_for_ids(ids: list[str]) -> dict[str, dict]:
    if not ids:
        return {}
    placeholders = ",".join(["%s"] * len(ids))
    rows = fetch_all(
        f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id IN ({placeholders})",
        tuple(ids),
    )
    return {r["paper_id"]: r for r in rows}


def _dedupe_edges(edges: list[GraphEdge]) -> list[GraphEdge]:
    seen: set[tuple[str, str]] = set()
    out: list[GraphEdge] = []
    for edge in edges:
        key = (edge.source, edge.target)
        if key not in seen:
            seen.add(key)
            out.append(edge)
    return out


def _node_from_row(row: dict, role: str) -> GraphNode:
    return GraphNode(
        id=row["paper_id"],
        label=row.get("title"),
        year=row.get("publication_year"),
        cited_by_count=row.get("cited_by_count") or 0,
        is_stub=bool(row.get("is_stub")),
        role=role,
    )


# --- public entry point ---------------------------------------------------

def find_bridge(
    source: str, target: str, max_edges: int = 5, shared_limit: int = 15
) -> BridgeOut | None:
    src = fetch_one(f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id = %s", (source,))
    tgt = fetch_one(f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id = %s", (target,))
    if not src or not tgt:
        return None

    path_rows = _shortest_path(source, target, max_edges)
    path_ids = [r["paper_id"] for r in path_rows]
    shared = _shared_references(source, target, shared_limit)
    co_cited = _co_citations(source, target, shared_limit)

    nodes: dict[str, GraphNode] = {}
    edges: list[GraphEdge] = []

    path_summaries: list[PaperSummary] = []
    if path_ids:
        row_map = _rows_for_ids(path_ids)
        for pid in path_ids:
            if pid not in row_map:
                continue
            role = "source" if pid == source else "target" if pid == target else "path"
            nodes[pid] = _node_from_row(row_map[pid], role)
        path_summaries = summaries_for_rows([row_map[p] for p in path_ids if p in row_map])
        # draw each edge in its real direction (citing -> cited)
        for row in path_rows[1:]:
            if row["parent_cites_child"]:
                edges.append(GraphEdge(source=row["parent_id"], target=row["paper_id"]))
            else:
                edges.append(GraphEdge(source=row["paper_id"], target=row["parent_id"]))

    for ref in shared:
        if ref.paper_id not in nodes:
            nodes[ref.paper_id] = GraphNode(
                id=ref.paper_id,
                label=ref.title,
                year=ref.publication_year,
                cited_by_count=ref.cited_by_count,
                is_stub=ref.is_stub,
                role="bridge",
            )
        edges.append(GraphEdge(source=source, target=ref.paper_id))
        edges.append(GraphEdge(source=target, target=ref.paper_id))

    if source not in nodes:
        nodes[source] = _node_from_row(src, "source")
    if target not in nodes:
        nodes[target] = _node_from_row(tgt, "target")

    message = None
    if not path_ids and not shared and not co_cited:
        message = (
            "No citation path or shared references were found within the imported "
            "data and the current search depth."
        )

    return BridgeOut(
        source=source,
        target=target,
        found=bool(path_ids) or bool(shared) or bool(co_cited),
        path_length=(len(path_ids) - 1) if path_ids else None,
        path=path_summaries,
        shared_references=shared,
        co_citations=co_cited,
        graph=GraphOut(nodes=list(nodes.values()), edges=_dedupe_edges(edges)),
        message=message,
    )

"""Read queries for authors: profiles, metrics, collaborators, and ego-graphs."""
from __future__ import annotations

from pydantic import BaseModel

from app.db import fetch_all, fetch_one
from app.models import PaperSummary
from app.repositories.papers import summaries_for_rows

_SUMMARY_COLS = "p.paper_id, p.title, p.publication_year, p.cited_by_count, p.is_stub"


# --- response models ------------------------------------------------------

class AuthorSummary(BaseModel):
    author_id: str
    name: str
    paper_count: int = 0
    citation_total: int = 0
    fields: list[str] = []


class AuthorList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[AuthorSummary]


class AuthorDetail(BaseModel):
    author_id: str
    name: str
    orcid: str | None = None
    paper_count: int = 0
    citation_total: int = 0
    collaborator_count: int = 0
    h_index: int = 0
    first_year: int | None = None
    last_year: int | None = None
    fields: list[str] = []
    top_papers: list[PaperSummary] = []


class Collaborator(BaseModel):
    author_id: str
    name: str
    shared_papers: int = 0
    citation_total: int = 0


class AuthorNode(BaseModel):
    id: str
    label: str | None = None
    paper_count: int = 0
    citation_total: int = 0
    role: str | None = None  # center | collaborator


class AuthorEdge(BaseModel):
    source: str
    target: str
    weight: int = 1


class AuthorGraph(BaseModel):
    nodes: list[AuthorNode] = []
    edges: list[AuthorEdge] = []


class PaperList(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[PaperSummary]


# --- helpers --------------------------------------------------------------

def _h_index(citations: list[int]) -> int:
    h = 0
    for rank, count in enumerate(sorted(citations, reverse=True), start=1):
        if count >= rank:
            h = rank
        else:
            break
    return h


def _fields_for_authors(author_ids: list[str]) -> dict[str, list[str]]:
    """Research fields per author over non-stub papers, most frequent first."""
    if not author_ids:
        return {}
    placeholders = ",".join(["%s"] * len(author_ids))
    rows = fetch_all(
        f"""SELECT pa.author_id, t.field_name, COUNT(DISTINCT p.paper_id) AS freq
            FROM paper_authors pa
            JOIN papers p ON p.paper_id = pa.paper_id AND p.is_stub = 0
            JOIN paper_topics pt ON pt.paper_id = p.paper_id
            JOIN v_topic_hierarchy t ON t.topic_id = pt.topic_id
            WHERE pa.author_id IN ({placeholders}) AND t.field_name IS NOT NULL
            GROUP BY pa.author_id, t.field_name
            ORDER BY pa.author_id, freq DESC, t.field_name""",
        tuple(author_ids),
    )
    out: dict[str, list[str]] = {}
    for row in rows:
        out.setdefault(row["author_id"], []).append(row["field_name"])
    return out


def _author_metrics(author_ids: list[str]) -> dict[str, dict]:
    """Non-stub paper_count and citation_total keyed by author_id."""
    if not author_ids:
        return {}
    placeholders = ",".join(["%s"] * len(author_ids))
    rows = fetch_all(
        f"""SELECT a.author_id,
                   COUNT(p.paper_id) AS paper_count,
                   COALESCE(SUM(p.cited_by_count), 0) AS citation_total
            FROM authors a
            LEFT JOIN paper_authors pa ON pa.author_id = a.author_id
            LEFT JOIN papers p ON p.paper_id = pa.paper_id AND p.is_stub = 0
            WHERE a.author_id IN ({placeholders})
            GROUP BY a.author_id""",
        tuple(author_ids),
    )
    return {
        r["author_id"]: {
            "paper_count": int(r["paper_count"]),
            "citation_total": int(r["citation_total"] or 0),
        }
        for r in rows
    }


def _collaborator_rows(author_id: str, limit: int) -> list[dict]:
    # The derived table aggregates every author's non-stub citation_total once,
    # then joins it onto the co-authorship self-join; cheap at this data size.
    return fetch_all(
        """SELECT pa2.author_id, a.name,
                  COUNT(DISTINCT pa2.paper_id) AS shared_papers,
                  COALESCE(ct.citation_total, 0) AS citation_total
           FROM paper_authors pa1
           JOIN paper_authors pa2
               ON pa2.paper_id = pa1.paper_id AND pa2.author_id <> pa1.author_id
           JOIN authors a ON a.author_id = pa2.author_id
           LEFT JOIN (
               SELECT pa.author_id, SUM(p.cited_by_count) AS citation_total
               FROM paper_authors pa
               JOIN papers p ON p.paper_id = pa.paper_id
               WHERE p.is_stub = 0
               GROUP BY pa.author_id
           ) ct ON ct.author_id = pa2.author_id
           WHERE pa1.author_id = %s
           GROUP BY pa2.author_id, a.name, ct.citation_total
           ORDER BY shared_papers DESC, citation_total DESC
           LIMIT %s""",
        (author_id, limit),
    )


def _coauthor_edges(author_ids: list[str]) -> list[AuthorEdge]:
    """Co-authorship edges among a set of authors, each undirected pair once."""
    if len(author_ids) < 2:
        return []
    placeholders = ",".join(["%s"] * len(author_ids))
    rows = fetch_all(
        f"""SELECT pa1.author_id AS source, pa2.author_id AS target,
                   COUNT(DISTINCT pa1.paper_id) AS weight
            FROM paper_authors pa1
            JOIN paper_authors pa2
                ON pa2.paper_id = pa1.paper_id AND pa1.author_id < pa2.author_id
            WHERE pa1.author_id IN ({placeholders}) AND pa2.author_id IN ({placeholders})
            GROUP BY pa1.author_id, pa2.author_id""",
        tuple(author_ids) * 2,
    )
    return [
        AuthorEdge(source=r["source"], target=r["target"], weight=int(r["weight"]))
        for r in rows
    ]


# --- queries --------------------------------------------------------------

def author_exists(author_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM authors WHERE author_id = %s", (author_id,)) is not None


def search_authors(
    q: str | None = None, limit: int = 20, offset: int = 0
) -> tuple[int, list[AuthorSummary]]:
    where = ""
    params: list = []
    if q:
        where = "WHERE a.name LIKE %s"
        params.append(f"%{q}%")

    total = fetch_one(f"SELECT COUNT(*) AS n FROM authors a {where}", tuple(params))["n"]
    rows = fetch_all(
        f"""SELECT a.author_id, a.name,
                   COUNT(p.paper_id) AS paper_count,
                   COALESCE(SUM(p.cited_by_count), 0) AS citation_total
            FROM authors a
            LEFT JOIN paper_authors pa ON pa.author_id = a.author_id
            LEFT JOIN papers p ON p.paper_id = pa.paper_id AND p.is_stub = 0
            {where}
            GROUP BY a.author_id, a.name
            ORDER BY citation_total DESC, paper_count DESC
            LIMIT %s OFFSET %s""",
        tuple(params + [limit, offset]),
    )
    fields = _fields_for_authors([r["author_id"] for r in rows])
    items = [
        AuthorSummary(
            author_id=r["author_id"],
            name=r["name"],
            paper_count=int(r["paper_count"]),
            citation_total=int(r["citation_total"] or 0),
            fields=fields.get(r["author_id"], [])[:3],
        )
        for r in rows
    ]
    return total, items


def get_author(author_id: str) -> AuthorDetail | None:
    author = fetch_one(
        "SELECT author_id, name, orcid FROM authors WHERE author_id = %s", (author_id,)
    )
    if not author:
        return None

    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM paper_authors pa JOIN papers p ON p.paper_id = pa.paper_id
            WHERE pa.author_id = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC""",
        (author_id,),
    )
    citations = [int(r["cited_by_count"] or 0) for r in rows]
    years = [r["publication_year"] for r in rows if r["publication_year"] is not None]
    collaborator_count = fetch_one(
        """SELECT COUNT(DISTINCT pa2.author_id) AS n
           FROM paper_authors pa1
           JOIN paper_authors pa2
               ON pa2.paper_id = pa1.paper_id AND pa2.author_id <> pa1.author_id
           WHERE pa1.author_id = %s""",
        (author_id,),
    )["n"]

    return AuthorDetail(
        author_id=author["author_id"],
        name=author["name"],
        orcid=author["orcid"],
        paper_count=len(rows),
        citation_total=sum(citations),
        collaborator_count=int(collaborator_count),
        h_index=_h_index(citations),
        first_year=min(years) if years else None,
        last_year=max(years) if years else None,
        fields=_fields_for_authors([author_id]).get(author_id, []),
        top_papers=summaries_for_rows(rows[:5]),
    )


def author_papers(author_id: str, limit: int = 50, offset: int = 0) -> tuple[int, list[PaperSummary]]:
    total = fetch_one(
        """SELECT COUNT(*) AS n
           FROM paper_authors pa JOIN papers p ON p.paper_id = pa.paper_id
           WHERE pa.author_id = %s AND p.is_stub = 0""",
        (author_id,),
    )["n"]
    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM paper_authors pa JOIN papers p ON p.paper_id = pa.paper_id
            WHERE pa.author_id = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC LIMIT %s OFFSET %s""",
        (author_id, limit, offset),
    )
    return total, summaries_for_rows(rows)


def collaborators(author_id: str, limit: int = 25) -> list[Collaborator]:
    return [
        Collaborator(
            author_id=r["author_id"],
            name=r["name"],
            shared_papers=int(r["shared_papers"]),
            citation_total=int(r["citation_total"] or 0),
        )
        for r in _collaborator_rows(author_id, limit)
    ]


def author_graph(author_id: str, limit: int = 20) -> AuthorGraph | None:
    center = fetch_one(
        "SELECT author_id, name FROM authors WHERE author_id = %s", (author_id,)
    )
    if not center:
        return None

    collabs = _collaborator_rows(author_id, limit)
    collab_ids = [r["author_id"] for r in collabs]
    metrics = _author_metrics([author_id] + collab_ids)

    center_metrics = metrics.get(author_id, {})
    nodes = [
        AuthorNode(
            id=author_id,
            label=center["name"],
            paper_count=center_metrics.get("paper_count", 0),
            citation_total=center_metrics.get("citation_total", 0),
            role="center",
        )
    ]
    for r in collabs:
        m = metrics.get(r["author_id"], {})
        nodes.append(
            AuthorNode(
                id=r["author_id"],
                label=r["name"],
                paper_count=m.get("paper_count", 0),
                citation_total=m.get("citation_total", 0),
                role="collaborator",
            )
        )

    edges = [
        AuthorEdge(source=author_id, target=r["author_id"], weight=int(r["shared_papers"]))
        for r in collabs
    ]
    edges += _coauthor_edges(collab_ids)
    return AuthorGraph(nodes=nodes, edges=edges)

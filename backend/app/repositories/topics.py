"""Read queries for the topics and fields landscape."""
from __future__ import annotations

from pydantic import BaseModel

from app.db import fetch_all, fetch_one
from app.models import PaperSummary
from app.repositories.papers import _SUMMARY_COLS, summaries_for_rows


class YearPoint(BaseModel):
    year: int
    paper_count: int


class TopicSummary(BaseModel):
    topic_id: str
    name: str
    field_name: str | None = None
    subfield_name: str | None = None
    paper_count: int = 0


class RelatedTopic(BaseModel):
    topic_id: str
    name: str
    field_name: str | None = None
    co_occurrence: int


class TopicListOut(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[TopicSummary]


class PaperListOut(BaseModel):
    total: int
    limit: int
    offset: int
    items: list[PaperSummary]


class FieldDetail(BaseModel):
    field_name: str
    paper_count: int
    topic_count: int
    top_topics: list[TopicSummary]
    top_papers: list[PaperSummary]
    trend: list[YearPoint]


class TopicDetail(BaseModel):
    topic_id: str
    name: str
    field_name: str | None = None
    subfield_name: str | None = None
    domain_name: str | None = None
    paper_count: int
    top_papers: list[PaperSummary]
    trend: list[YearPoint]
    related_topics: list[RelatedTopic]


def _topic_summary(row: dict) -> TopicSummary:
    return TopicSummary(
        topic_id=row["topic_id"],
        name=row["name"],
        field_name=row.get("field_name"),
        subfield_name=row.get("subfield_name"),
        paper_count=row.get("paper_count") or 0,
    )


def topic_exists(topic_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM topics WHERE topic_id = %s", (topic_id,)) is not None


def search_topics(
    q: str | None = None,
    field: str | None = None,
    limit: int = 30,
    offset: int = 0,
) -> tuple[int, list[TopicSummary]]:
    where = ["p.is_stub = 0"]
    params: list = []
    if q:
        where.append("t.name LIKE %s")
        params.append(f"%{q}%")
    if field:
        where.append("t.field_name = %s")
        params.append(field)
    where_sql = " AND ".join(where)

    total = fetch_one(
        f"""SELECT COUNT(DISTINCT t.topic_id) AS n
            FROM v_topic_hierarchy t
            JOIN paper_topics pt ON pt.topic_id = t.topic_id
            JOIN papers p ON p.paper_id = pt.paper_id
            WHERE {where_sql}""",
        tuple(params),
    )["n"]
    rows = fetch_all(
        f"""SELECT t.topic_id, t.name, t.field_name, t.subfield_name,
                   COUNT(DISTINCT p.paper_id) AS paper_count
            FROM v_topic_hierarchy t
            JOIN paper_topics pt ON pt.topic_id = t.topic_id
            JOIN papers p ON p.paper_id = pt.paper_id
            WHERE {where_sql}
            GROUP BY t.topic_id, t.name, t.field_name, t.subfield_name
            ORDER BY paper_count DESC, t.name
            LIMIT %s OFFSET %s""",
        tuple(params + [limit, offset]),
    )
    return total, [_topic_summary(r) for r in rows]


def get_field(field_name: str) -> FieldDetail | None:
    totals = fetch_one(
        """SELECT COUNT(DISTINCT p.paper_id) AS paper_count,
                  COUNT(DISTINCT t.topic_id) AS topic_count
           FROM paper_topics pt
           JOIN v_topic_hierarchy t ON t.topic_id = pt.topic_id
           JOIN papers p ON p.paper_id = pt.paper_id
           WHERE t.field_name = %s AND p.is_stub = 0""",
        (field_name,),
    )
    if not totals or not totals["paper_count"]:
        return None

    top_topics = fetch_all(
        """SELECT t.topic_id, t.name, t.field_name, t.subfield_name,
                  COUNT(DISTINCT p.paper_id) AS paper_count
           FROM v_topic_hierarchy t
           JOIN paper_topics pt ON pt.topic_id = t.topic_id
           JOIN papers p ON p.paper_id = pt.paper_id
           WHERE t.field_name = %s AND p.is_stub = 0
           GROUP BY t.topic_id, t.name, t.field_name, t.subfield_name
           ORDER BY paper_count DESC, t.name
           LIMIT 12""",
        (field_name,),
    )
    paper_rows = fetch_all(
        f"""SELECT DISTINCT {_SUMMARY_COLS}
            FROM papers p
            JOIN paper_topics pt ON pt.paper_id = p.paper_id
            JOIN v_topic_hierarchy t ON t.topic_id = pt.topic_id
            WHERE t.field_name = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC
            LIMIT 8""",
        (field_name,),
    )
    # Per-year counts across the field; distinct papers so multi-topic papers count once.
    trend = fetch_all(
        """SELECT p.publication_year AS year, COUNT(DISTINCT p.paper_id) AS paper_count
           FROM paper_topics pt
           JOIN v_topic_hierarchy t ON t.topic_id = pt.topic_id
           JOIN papers p ON p.paper_id = pt.paper_id
           WHERE t.field_name = %s AND p.is_stub = 0 AND p.publication_year IS NOT NULL
           GROUP BY p.publication_year
           ORDER BY p.publication_year""",
        (field_name,),
    )
    return FieldDetail(
        field_name=field_name,
        paper_count=totals["paper_count"],
        topic_count=totals["topic_count"],
        top_topics=[_topic_summary(r) for r in top_topics],
        top_papers=summaries_for_rows(paper_rows),
        trend=[YearPoint(**r) for r in trend],
    )


def get_topic(topic_id: str) -> TopicDetail | None:
    topic = fetch_one(
        """SELECT topic_id, name, field_name, subfield_name, domain_name
           FROM v_topic_hierarchy WHERE topic_id = %s""",
        (topic_id,),
    )
    if not topic:
        return None

    paper_count = fetch_one(
        """SELECT COUNT(DISTINCT p.paper_id) AS n
           FROM paper_topics pt JOIN papers p ON p.paper_id = pt.paper_id
           WHERE pt.topic_id = %s AND p.is_stub = 0""",
        (topic_id,),
    )["n"]
    paper_rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM paper_topics pt JOIN papers p ON p.paper_id = pt.paper_id
            WHERE pt.topic_id = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC
            LIMIT 8""",
        (topic_id,),
    )
    trend = fetch_all(
        """SELECT p.publication_year AS year, COUNT(*) AS paper_count
           FROM paper_topics pt JOIN papers p ON p.paper_id = pt.paper_id
           WHERE pt.topic_id = %s AND p.is_stub = 0 AND p.publication_year IS NOT NULL
           GROUP BY p.publication_year
           ORDER BY p.publication_year""",
        (topic_id,),
    )
    # Co-occurrence self-join on paper_topics: shared papers per other topic.
    related = fetch_all(
        """SELECT t.topic_id, t.name, t.field_name, COUNT(*) AS co_occurrence
           FROM paper_topics pt1
           JOIN paper_topics pt2 ON pt2.paper_id = pt1.paper_id AND pt2.topic_id <> pt1.topic_id
           JOIN v_topic_hierarchy t ON t.topic_id = pt2.topic_id
           WHERE pt1.topic_id = %s
           GROUP BY t.topic_id, t.name, t.field_name
           ORDER BY co_occurrence DESC, t.name
           LIMIT 10""",
        (topic_id,),
    )
    return TopicDetail(
        topic_id=topic["topic_id"],
        name=topic["name"],
        field_name=topic["field_name"],
        subfield_name=topic["subfield_name"],
        domain_name=topic["domain_name"],
        paper_count=paper_count,
        top_papers=summaries_for_rows(paper_rows),
        trend=[YearPoint(**r) for r in trend],
        related_topics=[RelatedTopic(**r) for r in related],
    )


def topic_papers(
    topic_id: str, limit: int = 50, offset: int = 0
) -> tuple[int, list[PaperSummary]]:
    total = fetch_one(
        """SELECT COUNT(*) AS n
           FROM paper_topics pt JOIN papers p ON p.paper_id = pt.paper_id
           WHERE pt.topic_id = %s AND p.is_stub = 0""",
        (topic_id,),
    )["n"]
    rows = fetch_all(
        f"""SELECT {_SUMMARY_COLS}
            FROM paper_topics pt JOIN papers p ON p.paper_id = pt.paper_id
            WHERE pt.topic_id = %s AND p.is_stub = 0
            ORDER BY p.cited_by_count DESC
            LIMIT %s OFFSET %s""",
        (topic_id, limit, offset),
    )
    return total, summaries_for_rows(rows)

"""Read queries and response models for paper enrichment data.

These models live here rather than in app/models.py because the enrichment
router is a self-contained addition; the lead folds the shared fields into the
paper-detail model separately.
"""
from __future__ import annotations

from pydantic import BaseModel

from app.db import fetch_all, fetch_one


class CitationHistoryPoint(BaseModel):
    year: int
    cited_by_count: int


class PaperLinks(BaseModel):
    paper_id: str
    oa_url: str | None = None
    pdf_url: str | None = None
    is_oa: bool | None = None
    venue: str | None = None
    doi: str | None = None


def paper_exists(paper_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM papers WHERE paper_id = %s", (paper_id,)) is not None


def get_citation_history(paper_id: str) -> list[CitationHistoryPoint]:
    """Return the paper's per-year citation history, ordered by year."""
    rows = fetch_all(
        """SELECT year, cited_by_count
           FROM paper_citation_history
           WHERE paper_id = %s
           ORDER BY year""",
        (paper_id,),
    )
    return [
        CitationHistoryPoint(year=row["year"], cited_by_count=row["cited_by_count"])
        for row in rows
    ]


def get_links(paper_id: str) -> PaperLinks | None:
    """Return the paper's open-access links, venue, and DOI, or None if missing."""
    row = fetch_one(
        """SELECT p.paper_id, p.oa_url, p.pdf_url, p.is_oa, v.name AS venue, p.doi
           FROM papers p LEFT JOIN venues v ON v.venue_id = p.venue_id
           WHERE p.paper_id = %s""",
        (paper_id,),
    )
    if not row:
        return None
    return PaperLinks(
        paper_id=row["paper_id"],
        oa_url=row["oa_url"],
        pdf_url=row["pdf_url"],
        is_oa=None if row["is_oa"] is None else bool(row["is_oa"]),
        venue=row["venue"],
        doi=row["doi"],
    )

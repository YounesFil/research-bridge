"""Paper enrichment endpoints: open-access links and per-year citation history.

These subpaths (/papers/{id}/links and /papers/{id}/citation-history) do not
collide with the existing papers router (/papers/{id}, /references, /citations,
/graph). The lead includes this router in app/main.py.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.repositories import enrichment as repo
from app.repositories.enrichment import CitationHistoryPoint, PaperLinks

router = APIRouter(prefix="/papers", tags=["enrichment"])


@router.get("/{paper_id}/citation-history", response_model=list[CitationHistoryPoint])
def citation_history(paper_id: str):
    if not repo.paper_exists(paper_id):
        raise HTTPException(status_code=404, detail="Paper not found")
    return repo.get_citation_history(paper_id)


@router.get("/{paper_id}/links", response_model=PaperLinks)
def links(paper_id: str):
    result = repo.get_links(paper_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Paper not found")
    return result

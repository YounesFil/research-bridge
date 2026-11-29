"""Graph-intelligence endpoints: suggested citations and influential papers."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.repositories import graph_ml as repo
from app.repositories.graph_ml import PageRankItem, Suggestion

router = APIRouter(prefix="/graph", tags=["graph"])


class SuggestedCitations(BaseModel):
    paper_id: str
    items: list[Suggestion] = []


@router.get("/suggested-citations/{paper_id}", response_model=SuggestedCitations)
def suggested_citations(paper_id: str, limit: int = Query(10, ge=1, le=50)):
    if not repo.paper_exists(paper_id):
        raise HTTPException(status_code=404, detail="Paper not found")
    items = repo.suggested_citations(paper_id, limit)
    return SuggestedCitations(paper_id=paper_id, items=items)


@router.get("/influential", response_model=list[PageRankItem])
def influential(limit: int = Query(20, ge=1, le=100)):
    return repo.influential(limit)

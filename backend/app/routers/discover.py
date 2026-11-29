"""Content-based semantic discovery: similar papers and the research map."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.repositories import discover as repo
from app.repositories.discover import MapNode, SimilarItem

router = APIRouter(prefix="/discover", tags=["discover"])


class SimilarResponse(BaseModel):
    paper_id: str
    items: list[SimilarItem] = []


class MapResponse(BaseModel):
    nodes: list[MapNode] = []


@router.get("/similar/{paper_id}", response_model=SimilarResponse)
def similar(paper_id: str, limit: int = Query(12, ge=1, le=50)):
    if not repo.paper_exists(paper_id):
        raise HTTPException(status_code=404, detail="Paper not found")
    return SimilarResponse(paper_id=paper_id, items=repo.similar_papers(paper_id, limit))


@router.get("/map", response_model=MapResponse)
def research_map(
    limit: int = Query(800, ge=1, le=5000),
    field: str | None = Query(None, description="restrict to a research field"),
):
    return MapResponse(nodes=repo.research_map(limit, field))

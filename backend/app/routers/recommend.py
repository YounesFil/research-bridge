"""Recommendation and reading-path endpoints."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.services.recommend import (
    CollectionRecommendations,
    PaperRecommendations,
    ReadingPath,
    reading_path,
    recommendations_for_collection,
    recommendations_for_paper,
)

router = APIRouter(prefix="/recommend", tags=["recommend"])


@router.get("/paper/{paper_id}", response_model=PaperRecommendations)
def related_papers(paper_id: str, limit: int = Query(15, ge=1, le=50)):
    items = recommendations_for_paper(paper_id, limit)
    if items is None:
        raise HTTPException(status_code=404, detail="Paper not found")
    return PaperRecommendations(paper_id=paper_id, items=items)


@router.get("/collection/{collection_id}", response_model=CollectionRecommendations)
def related_to_collection(collection_id: int, limit: int = Query(15, ge=1, le=50)):
    items = recommendations_for_collection(collection_id, limit)
    if items is None:
        raise HTTPException(status_code=404, detail="Collection not found")
    return CollectionRecommendations(collection_id=collection_id, items=items)


@router.get("/reading-path", response_model=ReadingPath)
def build_reading_path(
    paper_id: str = Query(..., description="OpenAlex id of the target paper"),
    max_papers: int = Query(10, ge=2, le=25, description="maximum papers in the path"),
):
    result = reading_path(paper_id, max_papers)
    if result is None:
        raise HTTPException(status_code=404, detail="Paper not found")
    return result

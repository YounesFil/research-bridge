"""Topics and fields landscape: browse, field detail, topic detail, topic papers."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.repositories import topics as repo
from app.repositories.topics import (
    FieldDetail,
    PaperListOut,
    TopicDetail,
    TopicListOut,
)

router = APIRouter(prefix="/topics", tags=["topics"])


@router.get("", response_model=TopicListOut)
def list_topics(
    q: str | None = Query(None, description="filter topics by name"),
    field: str | None = Query(None, description="restrict to a research field"),
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    total, items = repo.search_topics(q=q, field=field, limit=limit, offset=offset)
    return TopicListOut(total=total, limit=limit, offset=offset, items=items)


@router.get("/fields/{field_name}", response_model=FieldDetail)
def field_detail(field_name: str):
    field = repo.get_field(field_name)
    if field is None:
        raise HTTPException(status_code=404, detail="Field not found")
    return field


@router.get("/{topic_id}", response_model=TopicDetail)
def topic_detail(topic_id: str):
    topic = repo.get_topic(topic_id)
    if topic is None:
        raise HTTPException(status_code=404, detail="Topic not found")
    return topic


@router.get("/{topic_id}/papers", response_model=PaperListOut)
def topic_papers(
    topic_id: str,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    if not repo.topic_exists(topic_id):
        raise HTTPException(status_code=404, detail="Topic not found")
    total, items = repo.topic_papers(topic_id, limit=limit, offset=offset)
    return PaperListOut(total=total, limit=limit, offset=offset, items=items)

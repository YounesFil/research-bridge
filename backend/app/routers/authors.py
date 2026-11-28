"""Author profiles, papers, collaborators, and co-authorship ego-graphs."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.repositories import authors as repo
from app.repositories.authors import (
    AuthorDetail,
    AuthorGraph,
    AuthorList,
    Collaborator,
    PaperList,
)

router = APIRouter(prefix="/authors", tags=["authors"])


@router.get("", response_model=AuthorList)
def search(
    q: str | None = Query(None, description="filter by author name"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
):
    total, items = repo.search_authors(q=q, limit=limit, offset=offset)
    return AuthorList(total=total, limit=limit, offset=offset, items=items)


@router.get("/{author_id}", response_model=AuthorDetail)
def detail(author_id: str):
    author = repo.get_author(author_id)
    if not author:
        raise HTTPException(status_code=404, detail="Author not found")
    return author


@router.get("/{author_id}/papers", response_model=PaperList)
def papers(
    author_id: str,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    if not repo.author_exists(author_id):
        raise HTTPException(status_code=404, detail="Author not found")
    total, items = repo.author_papers(author_id, limit, offset)
    return PaperList(total=total, limit=limit, offset=offset, items=items)


@router.get("/{author_id}/collaborators", response_model=list[Collaborator])
def collaborators(author_id: str, limit: int = Query(25, ge=1, le=100)):
    if not repo.author_exists(author_id):
        raise HTTPException(status_code=404, detail="Author not found")
    return repo.collaborators(author_id, limit)


@router.get("/{author_id}/graph", response_model=AuthorGraph)
def graph(author_id: str, limit: int = Query(20, ge=1, le=100)):
    result = repo.author_graph(author_id, limit)
    if result is None:
        raise HTTPException(status_code=404, detail="Author not found")
    return result

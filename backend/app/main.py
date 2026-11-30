"""ResearchBridge API application."""
from __future__ import annotations

import mysql.connector
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.db import fetch_one
from app.routers import (
    authors,
    bridge,
    collections,
    discover,
    enrichment,
    graph_ml,
    insights,
    notes,
    papers,
    recommend,
    topics,
)

app = FastAPI(
    title="ResearchBridge API",
    version="0.1.0",
    description="Explore citation connections between scientific papers.",
)

# errors raised by the database itself (constraints, triggers, procedures).
# without this they all turn into a 500.
_DB_ERRORS = {
    1062: (409, "That already exists (for example a collection with the same name)."),
    1452: (404, "Referenced paper or collection does not exist."),
    3819: (422, "Value rejected by a CHECK constraint (empty name or note?)."),
}


@app.exception_handler(mysql.connector.Error)
async def db_error_handler(request: Request, err: mysql.connector.Error):
    if err.errno == 1644:  # SIGNAL SQLSTATE '45000' from a stored procedure
        return JSONResponse(status_code=400, content={"detail": err.msg})
    if err.errno in _DB_ERRORS:
        status, detail = _DB_ERRORS[err.errno]
        return JSONResponse(status_code=status, content={"detail": detail})
    raise err


# Open CORS for local development; restrict allow_origins before deploying.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(papers.router)
app.include_router(authors.router)
app.include_router(topics.router)
app.include_router(bridge.router)
app.include_router(recommend.router)
app.include_router(discover.router)
app.include_router(graph_ml.router)
app.include_router(enrichment.router)
app.include_router(collections.router)
app.include_router(notes.router)
app.include_router(insights.router)


@app.get("/", tags=["meta"])
def root():
    return {"name": "ResearchBridge API", "docs": "/docs", "health": "/health"}


@app.get("/health", tags=["meta"])
def health():
    try:
        fetch_one("SELECT 1 AS ok")
        database = "connected"
    except Exception:
        database = "unavailable"
    return {"status": "ok", "database": database}

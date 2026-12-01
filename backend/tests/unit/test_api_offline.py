"""API layer without a database: routing, validation, error mapping, new routers."""
from __future__ import annotations

import mysql.connector
import pytest
from fastapi.testclient import TestClient

from app import main
from app.main import app
from app.repositories import discover, enrichment, graph_ml
from app.repositories.discover import MapNode, SimilarItem
from app.repositories.enrichment import CitationHistoryPoint, PaperLinks
from app.repositories.graph_ml import PageRankItem, Suggestion


@pytest.fixture
def api():
    return TestClient(app, raise_server_exceptions=False)


# --- meta ------------------------------------------------------------------

def test_root(api):
    assert api.get("/").json() == {"name": "ResearchBridge API", "docs": "/docs", "health": "/health"}


def test_health_connected(api, monkeypatch):
    monkeypatch.setattr(main, "fetch_one", lambda sql: {"ok": 1})
    assert api.get("/health").json() == {"status": "ok", "database": "connected"}


def test_health_reports_unavailable_database_without_failing(api, monkeypatch):
    def boom(sql):
        raise mysql.connector.Error("down")

    monkeypatch.setattr(main, "fetch_one", boom)
    resp = api.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database": "unavailable"}


def test_every_router_is_mounted():
    paths = {r.path for r in app.routes}
    for expected in ["/papers", "/authors", "/topics", "/bridge", "/discover/map",
                     "/graph/influential", "/papers/{paper_id}/links", "/collections",
                     "/insights/fields", "/health"]:
        assert any(p == expected or p.startswith(expected.rstrip("/")) for p in paths), expected


def test_cors_headers_present(api):
    resp = api.options("/", headers={"Origin": "http://localhost:5173",
                                     "Access-Control-Request-Method": "GET"})
    assert resp.headers["access-control-allow-origin"] == "*"


# --- database error mapping ------------------------------------------------

def _raise_db_error(monkeypatch, errno, msg="db says no"):
    def boom(*a, **k):
        raise mysql.connector.Error(msg=msg, errno=errno)

    monkeypatch.setattr(discover, "paper_exists", boom)


@pytest.mark.parametrize(
    "errno,status",
    [(1062, 409), (1452, 404), (3819, 422)],
)
def test_known_database_errors_map_to_http_status(api, monkeypatch, errno, status):
    _raise_db_error(monkeypatch, errno)
    resp = api.get("/discover/similar/W1")
    assert resp.status_code == status
    assert resp.json()["detail"]


def test_stored_procedure_signal_becomes_400_with_message(api, monkeypatch):
    _raise_db_error(monkeypatch, 1644, "max_hops must be positive")
    resp = api.get("/discover/similar/W1")
    assert resp.status_code == 400
    assert resp.json() == {"detail": "max_hops must be positive"}


def test_unknown_database_error_is_a_500(api, monkeypatch):
    _raise_db_error(monkeypatch, 9999)
    assert api.get("/discover/similar/W1").status_code == 500


# --- discover router -------------------------------------------------------

def test_similar_404_for_unknown_paper(api, monkeypatch):
    monkeypatch.setattr(discover, "paper_exists", lambda pid: False)
    assert api.get("/discover/similar/W0").status_code == 404


def test_similar_returns_items_and_forwards_limit(api, monkeypatch):
    seen = {}
    monkeypatch.setattr(discover, "paper_exists", lambda pid: True)
    monkeypatch.setattr(discover, "similar_papers",
                        lambda pid, limit: seen.update(limit=limit) or
                        [SimilarItem(paper_id="W2", similarity=0.9)])
    body = api.get("/discover/similar/W1", params={"limit": 3}).json()
    assert seen["limit"] == 3
    assert body["paper_id"] == "W1"
    assert body["items"][0]["paper_id"] == "W2" and body["items"][0]["similarity"] == 0.9


@pytest.mark.parametrize("limit", [0, 51, -1, "abc"])
def test_similar_limit_validation(api, monkeypatch, limit):
    monkeypatch.setattr(discover, "paper_exists", lambda pid: True)
    assert api.get("/discover/similar/W1", params={"limit": limit}).status_code == 422


def test_map_passes_field_and_limit(api, monkeypatch):
    seen = {}
    monkeypatch.setattr(discover, "research_map",
                        lambda limit, field: seen.update(limit=limit, field=field) or
                        [MapNode(paper_id="W1", x=1, y=2, cluster=0)])
    body = api.get("/discover/map", params={"limit": 7, "field": "Physics"}).json()
    assert seen == {"limit": 7, "field": "Physics"}
    assert body["nodes"][0]["paper_id"] == "W1"


def test_map_defaults_and_bounds(api, monkeypatch):
    seen = {}
    monkeypatch.setattr(discover, "research_map",
                        lambda limit, field: seen.update(limit=limit, field=field) or [])
    assert api.get("/discover/map").json() == {"nodes": []}
    assert seen == {"limit": 800, "field": None}
    assert api.get("/discover/map", params={"limit": 5001}).status_code == 422
    assert api.get("/discover/map", params={"limit": 0}).status_code == 422


# --- enrichment router -----------------------------------------------------

def test_citation_history_404_and_success(api, monkeypatch):
    monkeypatch.setattr(enrichment, "paper_exists", lambda pid: pid == "W1")
    monkeypatch.setattr(enrichment, "get_citation_history",
                        lambda pid: [CitationHistoryPoint(year=2020, cited_by_count=4)])
    assert api.get("/papers/W0/citation-history").status_code == 404
    assert api.get("/papers/W1/citation-history").json() == [{"year": 2020, "cited_by_count": 4}]


def test_links_404_and_success(api, monkeypatch):
    monkeypatch.setattr(enrichment, "get_links",
                        lambda pid: PaperLinks(paper_id=pid, is_oa=True, venue="Nature")
                        if pid == "W1" else None)
    assert api.get("/papers/W0/links").status_code == 404
    body = api.get("/papers/W1/links").json()
    assert body["venue"] == "Nature" and body["is_oa"] is True and body["pdf_url"] is None


def test_get_links_maps_row_to_model(monkeypatch):
    row = {"paper_id": "W1", "oa_url": "u", "pdf_url": None, "is_oa": 0, "venue": "V", "doi": "d"}
    monkeypatch.setattr(enrichment, "fetch_one", lambda sql, params: row)
    links = enrichment.get_links("W1")
    assert links.is_oa is False and links.venue == "V"
    row["is_oa"] = None
    assert enrichment.get_links("W1").is_oa is None
    monkeypatch.setattr(enrichment, "fetch_one", lambda sql, params: None)
    assert enrichment.get_links("W1") is None


def test_get_citation_history_maps_rows(monkeypatch):
    monkeypatch.setattr(enrichment, "fetch_all", lambda sql, params: [
        {"year": 2019, "cited_by_count": 1}, {"year": 2020, "cited_by_count": 3}])
    assert [p.year for p in enrichment.get_citation_history("W1")] == [2019, 2020]


def test_enrichment_paper_exists(monkeypatch):
    monkeypatch.setattr(enrichment, "fetch_one", lambda sql, params: {"x": 1})
    assert enrichment.paper_exists("W1") is True
    monkeypatch.setattr(enrichment, "fetch_one", lambda sql, params: None)
    assert enrichment.paper_exists("W1") is False


# --- graph router ----------------------------------------------------------

def test_suggested_citations(api, monkeypatch):
    monkeypatch.setattr(graph_ml, "paper_exists", lambda pid: pid == "W1")
    monkeypatch.setattr(graph_ml, "suggested_citations",
                        lambda pid, limit: [Suggestion(paper_id="W2", score=1.5, common_neighbors=2)])
    assert api.get("/graph/suggested-citations/W0").status_code == 404
    body = api.get("/graph/suggested-citations/W1").json()
    assert body["items"][0] == {**body["items"][0], "paper_id": "W2", "score": 1.5,
                                "common_neighbors": 2}


@pytest.mark.parametrize("path,bad", [
    ("/graph/suggested-citations/W1", 0), ("/graph/suggested-citations/W1", 51),
    ("/graph/influential", 0), ("/graph/influential", 101),
])
def test_graph_limit_validation(api, monkeypatch, path, bad):
    monkeypatch.setattr(graph_ml, "paper_exists", lambda pid: True)
    assert api.get(path, params={"limit": bad}).status_code == 422


def test_influential(api, monkeypatch):
    seen = {}
    monkeypatch.setattr(graph_ml, "influential",
                        lambda limit: seen.update(limit=limit) or
                        [PageRankItem(paper_id="W1", pagerank=0.3, rank=1)])
    body = api.get("/graph/influential", params={"limit": 4}).json()
    assert seen["limit"] == 4
    assert body[0]["rank"] == 1 and body[0]["pagerank"] == 0.3

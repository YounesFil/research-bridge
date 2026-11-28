"""Dataset analytics endpoints for the insights dashboard.

The field, trend, influential, and cross-field endpoints may be served from a
short-lived in-memory cache, so these tests assert on response shape and value
types rather than on exact, mutation-driven counts.
"""
from __future__ import annotations

STATS_KEYS = {
    "papers",
    "papers_full",
    "citations",
    "authors",
    "topics",
    "collections",
    "notes",
}


def test_stats_has_documented_integer_keys(client):
    resp = client.get("/insights/stats")
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == STATS_KEYS
    assert all(isinstance(v, int) for v in body.values())
    assert body["papers"] >= 1


def test_fields_returns_field_counts(client):
    resp = client.get("/insights/fields")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list) and data
    for row in data:
        assert isinstance(row["field_name"], str)
        assert isinstance(row["paper_count"], int)


def test_trends_returns_year_counts(client):
    resp = client.get("/insights/trends")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list) and data
    for row in data:
        assert isinstance(row["year"], int)
        assert isinstance(row["paper_count"], int)


def test_influential_returns_expected_keys(client):
    resp = client.get("/insights/influential", params={"limit": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list) and data
    for row in data:
        assert "paper_id" in row
        assert isinstance(row["local_citation_count"], int)
        assert isinstance(row["cited_by_count"], int)


def test_cross_field_returns_multi_field_bridges(client):
    resp = client.get("/insights/cross-field", params={"limit": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list)
    for row in data:
        assert "paper_id" in row
        assert isinstance(row["fields"], list)
        assert row["field_count"] >= 2
        assert isinstance(row["local_citation_count"], int)

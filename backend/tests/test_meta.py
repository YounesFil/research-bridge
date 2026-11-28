"""Meta endpoints: service root and health check."""
from __future__ import annotations


def test_health_reports_database_connected(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"


def test_root_returns_service_descriptor(client):
    resp = client.get("/")
    assert resp.status_code == 200
    body = resp.json()
    assert body["name"] == "ResearchBridge API"

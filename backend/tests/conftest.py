"""Shared pytest fixtures for the ResearchBridge API test suite.

The suite runs the FastAPI application in-process against the live local
MySQL database. No server process or network port is required. Real entity
ids are discovered dynamically through the API so the tests stay meaningful
as the imported dataset grows or is re-seeded, rather than depending on a
fixed id that may not exist in a given copy of the data.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="session")
def client() -> TestClient:
    """A TestClient bound to the application, shared across the session."""
    return TestClient(app)


@pytest.fixture(scope="session")
def real_paper_id(client: TestClient) -> str:
    """The id of a real, non-stub paper (the most-cited one in the dataset)."""
    resp = client.get("/papers", params={"limit": 1})
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert items, "dataset has no papers; cannot run paper tests"
    return items[0]["paper_id"]


@pytest.fixture(scope="session")
def real_author_id(client: TestClient) -> str:
    """The id of a real author (the one with the highest citation total)."""
    resp = client.get("/authors", params={"limit": 1})
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert items, "dataset has no authors; cannot run author tests"
    return items[0]["author_id"]


@pytest.fixture(scope="session")
def real_topic(client: TestClient) -> dict:
    """A real topic row, exposing at least topic_id and field_name."""
    resp = client.get("/topics", params={"limit": 1})
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert items, "dataset has no topics; cannot run topic tests"
    return items[0]


@pytest.fixture(scope="session")
def real_field(client: TestClient) -> str:
    """A real research field name guaranteed to be non-null and populated."""
    resp = client.get("/insights/fields", params={"limit": 1})
    assert resp.status_code == 200
    fields = resp.json()
    assert fields, "dataset has no fields; cannot run field tests"
    return fields[0]["field_name"]


@pytest.fixture(scope="session")
def influential_papers(client: TestClient) -> list[str]:
    """Ids of the most locally-cited papers, used as well-connected seeds.

    The two most influential papers reliably share references and co-citations,
    which makes them a good pair for the bridge, related, and reading-path
    endpoints.
    """
    resp = client.get("/insights/influential", params={"limit": 5})
    assert resp.status_code == 200
    ids = [p["paper_id"] for p in resp.json()]
    assert len(ids) >= 2, "need at least two influential papers for bridge tests"
    return ids

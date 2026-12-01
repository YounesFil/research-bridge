"""Content-based discovery: similar papers and the research map (live database)."""
from __future__ import annotations

import json

import pytest

from app.repositories import discover


@pytest.fixture(scope="module")
def embedded_paper_id() -> str:
    """A paper that is in the precomputed embedding index."""
    ids = discover._get_index().ids
    if not ids:
        pytest.skip("semantic artifacts have not been built")
    return ids[0]


def test_similar_unknown_paper_is_404(client):
    assert client.get("/discover/similar/W0").status_code == 404


def test_similar_shape_and_ordering(client, embedded_paper_id):
    resp = client.get(f"/discover/similar/{embedded_paper_id}", params={"limit": 10})
    assert resp.status_code == 200
    body = resp.json()
    assert body["paper_id"] == embedded_paper_id
    items = body["items"]
    assert 0 < len(items) <= 10
    sims = [i["similarity"] for i in items]
    assert sims == sorted(sims, reverse=True)
    assert all(-1.0 <= s <= 1.0 for s in sims)
    assert embedded_paper_id not in {i["paper_id"] for i in items}
    assert len({i["paper_id"] for i in items}) == len(items)


def test_similar_limit_is_respected(client, embedded_paper_id):
    items = client.get(f"/discover/similar/{embedded_paper_id}", params={"limit": 3}).json()["items"]
    assert len(items) <= 3


@pytest.mark.parametrize("limit", [0, 51])
def test_similar_rejects_out_of_range_limit(client, embedded_paper_id, limit):
    assert client.get(f"/discover/similar/{embedded_paper_id}", params={"limit": limit}).status_code == 422


def test_similar_paper_without_embedding_returns_empty_list(client, embedded_paper_id):
    """A real paper missing from the index is not an error, just no suggestions."""
    indexed = set(discover._get_index().ids)
    resp = client.get("/papers", params={"limit": 100})
    outside = next((p["paper_id"] for p in resp.json()["items"] if p["paper_id"] not in indexed), None)
    if outside is None:
        pytest.skip("every sampled paper is embedded")
    body = client.get(f"/discover/similar/{outside}").json()
    assert body["items"] == []


def test_map_returns_nodes_with_coordinates(client):
    resp = client.get("/discover/map", params={"limit": 50})
    assert resp.status_code == 200
    nodes = resp.json()["nodes"]
    assert 0 < len(nodes) <= 50
    for n in nodes:
        assert {"paper_id", "x", "y", "cluster", "cited_by_count"} <= n.keys()
        assert -100.001 <= n["x"] <= 100.001 and -100.001 <= n["y"] <= 100.001
        assert isinstance(n["cluster"], int)


def test_map_is_ordered_most_cited_first(client):
    counts = [n["cited_by_count"] for n in client.get("/discover/map", params={"limit": 100}).json()["nodes"]]
    assert counts == sorted(counts, reverse=True)


def test_map_field_filter_narrows_results(client, real_field):
    everything = client.get("/discover/map", params={"limit": 5000}).json()["nodes"]
    narrowed = client.get("/discover/map", params={"limit": 5000, "field": real_field}).json()["nodes"]
    assert 0 < len(narrowed) <= len(everything)


def test_map_unknown_field_is_empty_not_an_error(client):
    resp = client.get("/discover/map", params={"field": "No Such Field"})
    assert resp.status_code == 200 and resp.json()["nodes"] == []


@pytest.mark.parametrize("limit", [0, 5001])
def test_map_rejects_out_of_range_limit(client, limit):
    assert client.get("/discover/map", params={"limit": limit}).status_code == 422


def test_embedding_index_matches_map_table(client):
    """Papers on the map should come from the same build as the embeddings."""
    indexed = set(json.loads(discover._IDS_PATH.read_text())) if discover._IDS_PATH.exists() else set()
    if not indexed:
        pytest.skip("semantic artifacts have not been built")
    nodes = client.get("/discover/map", params={"limit": 200}).json()["nodes"]
    assert nodes and all(n["paper_id"] in indexed for n in nodes)

"""Paper search, detail, references, citations, and ego-graph endpoints."""
from __future__ import annotations

SEARCH_KEYS = {"total", "limit", "offset", "items"}


def test_search_returns_search_result_shape(client):
    resp = client.get("/papers", params={"limit": 5})
    assert resp.status_code == 200
    body = resp.json()
    assert SEARCH_KEYS.issubset(body.keys())
    assert body["limit"] == 5
    assert body["offset"] == 0
    assert isinstance(body["items"], list)
    assert len(body["items"]) <= 5
    for item in body["items"]:
        assert "paper_id" in item
        assert item["is_stub"] is False


def test_query_filter_narrows_results(client):
    full = client.get("/papers", params={"limit": 1}).json()["total"]
    filtered = client.get("/papers", params={"q": "learning", "limit": 1}).json()["total"]
    assert 0 < filtered < full


def test_pagination_changes_first_item(client):
    first = client.get("/papers", params={"limit": 1, "offset": 0}).json()["items"]
    second = client.get("/papers", params={"limit": 1, "offset": 1}).json()["items"]
    assert first and second
    assert first[0]["paper_id"] != second[0]["paper_id"]


def test_detail_has_expected_fields(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["paper_id"] == real_paper_id
    assert isinstance(body["authors_detail"], list)
    assert isinstance(body["topics"], list)
    assert isinstance(body["reference_count"], int)
    assert isinstance(body["local_citation_count"], int)


def test_detail_unknown_id_returns_404(client):
    resp = client.get("/papers/W0")
    assert resp.status_code == 404


def test_references_endpoint_returns_list(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}/references")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


def test_citations_endpoint_returns_list(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}/citations")
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


def test_graph_returns_nodes_edges_with_seed(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}/graph")
    assert resp.status_code == 200
    body = resp.json()
    assert "nodes" in body and "edges" in body
    node_ids = {n["id"] for n in body["nodes"]}
    assert real_paper_id in node_ids


def test_graph_unknown_id_returns_404(client):
    resp = client.get("/papers/W0/graph")
    assert resp.status_code == 404

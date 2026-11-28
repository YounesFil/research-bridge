"""Author profiles, papers, collaborators, and co-authorship ego-graphs."""
from __future__ import annotations


def _non_increasing(values):
    return all(a >= b for a, b in zip(values, values[1:]))


def test_list_shape_and_citation_ordering(client):
    resp = client.get("/authors", params={"limit": 5})
    assert resp.status_code == 200
    body = resp.json()
    assert {"total", "limit", "offset", "items"}.issubset(body.keys())
    totals = [a["citation_total"] for a in body["items"]]
    assert _non_increasing(totals)


def test_query_filter_matches_name(client):
    sample = client.get("/authors", params={"limit": 1}).json()["items"][0]
    term = sample["name"].split()[0]
    resp = client.get("/authors", params={"q": term, "limit": 10})
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert items
    assert all(term.lower() in a["name"].lower() for a in items)


def test_detail_has_metric_fields_and_top_papers(client, real_author_id):
    resp = client.get(f"/authors/{real_author_id}")
    assert resp.status_code == 200
    body = resp.json()
    for key in ("h_index", "paper_count", "citation_total", "collaborator_count"):
        assert isinstance(body[key], int)
    assert isinstance(body["top_papers"], list)


def test_papers_pagination_shape(client, real_author_id):
    resp = client.get(f"/authors/{real_author_id}/papers", params={"limit": 3, "offset": 0})
    assert resp.status_code == 200
    body = resp.json()
    assert {"total", "limit", "offset", "items"}.issubset(body.keys())
    assert len(body["items"]) <= 3


def test_collaborators_sorted_by_shared_papers(client, real_author_id):
    resp = client.get(f"/authors/{real_author_id}/collaborators", params={"limit": 10})
    assert resp.status_code == 200
    shared = [c["shared_papers"] for c in resp.json()]
    assert _non_increasing(shared)


def test_graph_has_center_and_edges(client, real_author_id):
    resp = client.get(f"/authors/{real_author_id}/graph")
    assert resp.status_code == 200
    body = resp.json()
    roles = [n.get("role") for n in body["nodes"]]
    assert "center" in roles
    assert len(body["edges"]) >= 1


def test_detail_unknown_id_returns_404(client):
    resp = client.get("/authors/A0")
    assert resp.status_code == 404

"""Suggested citations (link prediction) and PageRank influence (live database)."""
from __future__ import annotations

import pytest


def test_influential_default_shape(client):
    resp = client.get("/graph/influential")
    assert resp.status_code == 200
    items = resp.json()
    assert 0 < len(items) <= 20
    for item in items:
        assert {"paper_id", "pagerank", "rank", "title"} <= item.keys()
        assert item["pagerank"] > 0


def test_influential_ranks_are_consecutive_and_scores_descend(client):
    items = client.get("/graph/influential", params={"limit": 30}).json()
    assert [i["rank"] for i in items] == list(range(1, len(items) + 1))
    scores = [i["pagerank"] for i in items]
    assert scores == sorted(scores, reverse=True)


def test_influential_limit(client):
    assert len(client.get("/graph/influential", params={"limit": 3}).json()) == 3


@pytest.mark.parametrize("limit", [0, 101])
def test_influential_rejects_out_of_range_limit(client, limit):
    assert client.get("/graph/influential", params={"limit": limit}).status_code == 422


def test_pagerank_scores_form_a_distribution(client):
    """PageRank over the whole graph sums to ~1, so the top-100 must sum to at most 1."""
    total = sum(i["pagerank"] for i in client.get("/graph/influential", params={"limit": 100}).json())
    assert 0 < total <= 1.0 + 1e-6


def test_suggested_unknown_paper_is_404(client):
    assert client.get("/graph/suggested-citations/W0").status_code == 404


def test_suggestions_shape_and_ordering(client, real_paper_id):
    resp = client.get(f"/graph/suggested-citations/{real_paper_id}", params={"limit": 15})
    assert resp.status_code == 200
    body = resp.json()
    assert body["paper_id"] == real_paper_id
    items = body["items"]
    assert len(items) <= 15
    scores = [i["score"] for i in items]
    assert scores == sorted(scores, reverse=True)
    for item in items:
        assert item["common_neighbors"] >= 1
        assert item["score"] >= 0
        assert item["is_stub"] is False


def test_suggestions_exclude_self_and_existing_references(client, real_paper_id):
    items = client.get(f"/graph/suggested-citations/{real_paper_id}", params={"limit": 50}).json()["items"]
    refs = {r["paper_id"] for r in client.get(f"/papers/{real_paper_id}/references",
                                              params={"limit": 1000}).json()}
    ids = {i["paper_id"] for i in items}
    assert real_paper_id not in ids
    assert not (ids & refs)
    assert len(ids) == len(items)


def test_suggestions_exclude_direct_citers(client, real_paper_id):
    """Suggested papers are two hops away, so none can already cite the target."""
    items = client.get(f"/graph/suggested-citations/{real_paper_id}", params={"limit": 50}).json()["items"]
    citers = {c["paper_id"] for c in client.get(f"/papers/{real_paper_id}/citations",
                                                params={"limit": 1000}).json()}
    assert not ({i["paper_id"] for i in items} & citers)


def test_suggestions_limit_and_validation(client, real_paper_id):
    assert len(client.get(f"/graph/suggested-citations/{real_paper_id}",
                          params={"limit": 2}).json()["items"]) <= 2
    for bad in (0, 51):
        assert client.get(f"/graph/suggested-citations/{real_paper_id}",
                          params={"limit": bad}).status_code == 422


def test_well_connected_papers_get_suggestions(client, influential_papers):
    got = [client.get(f"/graph/suggested-citations/{pid}").json()["items"] for pid in influential_papers]
    assert any(got), "at least one influential paper should have two-hop candidates"

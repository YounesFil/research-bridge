"""Related-paper recommendations, reading paths, and collection recommendations."""
from __future__ import annotations


def test_related_papers_scored_sorted_and_seed_excluded(client, influential_papers):
    seed = influential_papers[0]
    resp = client.get(f"/recommend/paper/{seed}", params={"limit": 10})
    assert resp.status_code == 200
    body = resp.json()
    assert body["paper_id"] == seed
    items = body["items"]
    assert items, "an influential seed should yield recommendations"

    scores = [it["score"] for it in items]
    for item in items:
        assert 0.0 <= item["score"] <= 1.0
        assert isinstance(item["reasons"], dict)
        assert {"co_citation", "shared_references", "topic_overlap", "direct"} == set(
            item["reasons"].keys()
        )
    assert all(a >= b for a, b in zip(scores, scores[1:]))
    assert seed not in [it["paper_id"] for it in items]


def test_related_papers_unknown_id_returns_404(client):
    resp = client.get("/recommend/paper/W0")
    assert resp.status_code == 404


def test_reading_path_ends_at_target_and_respects_bound(client, influential_papers):
    max_papers = 6
    resp = client.get(
        "/recommend/reading-path",
        params={"paper_id": influential_papers[0], "max_papers": max_papers},
    )
    assert resp.status_code == 200
    steps = resp.json()["steps"]
    assert steps
    assert len(steps) <= max_papers
    assert steps[-1]["role"] == "target"
    assert [s["step"] for s in steps] == list(range(1, len(steps) + 1))


def test_collection_recommendations_unknown_id_returns_404(client):
    resp = client.get("/recommend/collection/999999999")
    assert resp.status_code == 404

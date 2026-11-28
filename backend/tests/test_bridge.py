"""The Bridge Finder endpoint."""
from __future__ import annotations


def test_bridge_connects_two_influential_papers(client, influential_papers):
    source, target = influential_papers[0], influential_papers[1]
    resp = client.get("/bridge", params={"source": source, "target": target})
    assert resp.status_code == 200
    body = resp.json()
    assert body["source"] == source
    assert body["target"] == target
    assert isinstance(body["found"], bool)
    # The graph always carries at least the source and target nodes.
    assert len(body["graph"]["nodes"]) >= 2
    # `found` is defined as having any connection: a path, shared refs, or co-citations.
    has_connection = bool(body["path"]) or bool(body["shared_references"]) or bool(
        body["co_citations"]
    )
    assert body["found"] == has_connection


def test_bridge_is_symmetric(client, influential_papers):
    source, target = influential_papers[0], influential_papers[1]
    forward = client.get("/bridge", params={"source": source, "target": target})
    reverse = client.get("/bridge", params={"source": target, "target": source})
    assert forward.status_code == 200
    assert reverse.status_code == 200
    assert forward.json()["found"] == reverse.json()["found"]


def test_bridge_unknown_id_is_handled(client, influential_papers):
    resp = client.get(
        "/bridge", params={"source": influential_papers[0], "target": "W0"}
    )
    assert resp.status_code in (404, 422)

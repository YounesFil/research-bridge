"""Topics and fields landscape: browse, detail, field detail, and routing."""
from __future__ import annotations


def test_list_shape(client):
    resp = client.get("/topics", params={"limit": 5})
    assert resp.status_code == 200
    body = resp.json()
    assert {"total", "limit", "offset", "items"}.issubset(body.keys())
    assert len(body["items"]) <= 5


def test_field_filter_restricts_items(client, real_field):
    resp = client.get("/topics", params={"field": real_field, "limit": 20})
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert items
    assert all(t["field_name"] == real_field for t in items)


def test_detail_has_trend_and_related_topics(client, real_topic):
    resp = client.get(f"/topics/{real_topic['topic_id']}")
    assert resp.status_code == 200
    body = resp.json()
    assert isinstance(body["trend"], list)
    assert isinstance(body["related_topics"], list)


def test_topic_papers_pagination_shape(client, real_topic):
    resp = client.get(f"/topics/{real_topic['topic_id']}/papers", params={"limit": 3})
    assert resp.status_code == 200
    body = resp.json()
    assert {"total", "limit", "offset", "items"}.issubset(body.keys())
    assert len(body["items"]) <= 3


def test_field_detail_shape(client, real_field):
    resp = client.get(f"/topics/fields/{real_field}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["field_name"] == real_field
    assert isinstance(body["top_topics"], list)
    assert isinstance(body["top_papers"], list)
    assert isinstance(body["trend"], list)


def test_field_route_not_misrouted_to_topic_route(client, real_field):
    """/topics/fields/{field} must resolve to the field route, not the
    /{topic_id} route, so the payload is a FieldDetail (top_topics) and not a
    TopicDetail (related_topics)."""
    body = client.get(f"/topics/fields/{real_field}").json()
    assert "top_topics" in body
    assert "related_topics" not in body


def test_unknown_topic_returns_404(client):
    resp = client.get("/topics/T0")
    assert resp.status_code == 404


def test_unknown_field_returns_404(client):
    resp = client.get("/topics/fields/NoSuchFieldXYZ")
    assert resp.status_code == 404

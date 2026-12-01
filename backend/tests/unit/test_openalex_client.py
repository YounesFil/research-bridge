"""OpenAlexClient behaviour against a mocked HTTP transport (no network)."""
from __future__ import annotations

import httpx
import pytest

from ingestion import openalex_client as oc
from ingestion.openalex_client import OpenAlexClient


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    sleeps = []
    monkeypatch.setattr(oc.time, "sleep", lambda s: sleeps.append(s))
    return sleeps


def make_client(handler, mailto="me@example.org"):
    client = OpenAlexClient(base_url="https://api.test/", mailto=mailto)
    client._client = httpx.Client(
        base_url="https://api.test", transport=httpx.MockTransport(handler)
    )
    return client


def test_base_url_trailing_slash_is_stripped():
    assert OpenAlexClient(base_url="https://x.test///").base_url == "https://x.test"


def test_mailto_is_sent_when_configured():
    seen = {}

    def handler(request):
        seen.update(dict(request.url.params))
        return httpx.Response(200, json={"results": []})

    make_client(handler).search_works("graphs")
    assert seen["mailto"] == "me@example.org"
    assert seen["search"] == "graphs"
    assert seen["sort"] == "cited_by_count:desc"


def test_mailto_omitted_when_empty():
    seen = {}

    def handler(request):
        seen.update(dict(request.url.params))
        return httpx.Response(200, json={"results": []})

    make_client(handler, mailto="").search_works("graphs")
    assert "mailto" not in seen


@pytest.mark.parametrize("limit,per_page", [(0, "1"), (5, "5"), (500, "200")])
def test_search_per_page_is_clamped(limit, per_page):
    seen = {}

    def handler(request):
        seen.update(dict(request.url.params))
        return httpx.Response(200, json={"results": []})

    make_client(handler).search_works("x", limit=limit)
    assert seen["per_page"] == per_page


def test_search_truncates_results_to_limit():
    results = [{"id": f"W{i}"} for i in range(10)]
    client = make_client(lambda r: httpx.Response(200, json={"results": results}))
    assert len(client.search_works("x", limit=3)) == 3


def test_search_missing_results_key_gives_empty_list():
    client = make_client(lambda r: httpx.Response(200, json={}))
    assert client.search_works("x") == []


def test_retries_on_429_then_succeeds(no_sleep):
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) < 3:
            return httpx.Response(429)
        return httpx.Response(200, json={"results": [{"id": "W1"}]})

    assert make_client(handler).search_works("x") == [{"id": "W1"}]
    assert len(calls) == 3
    assert no_sleep[:2] == [2.0, 4.0]  # linear backoff


def test_retries_on_5xx():
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(503) if len(calls) == 1 else httpx.Response(200, json={"results": []})

    make_client(handler).search_works("x")
    assert len(calls) == 2


def test_gives_up_after_five_attempts_on_persistent_429():
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(429)

    with pytest.raises(httpx.HTTPStatusError):
        make_client(handler).search_works("x")
    assert len(calls) == 5


def test_backoff_is_capped_at_ten_seconds(no_sleep):
    with pytest.raises(httpx.HTTPStatusError):
        make_client(lambda r: httpx.Response(500)).search_works("x")
    assert max(no_sleep) <= 10.0


def test_4xx_is_not_retried():
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(404)

    with pytest.raises(httpx.HTTPStatusError):
        make_client(handler).search_works("x")
    assert len(calls) == 1


def test_transport_errors_are_retried():
    calls = []

    def handler(request):
        calls.append(1)
        if len(calls) < 2:
            raise httpx.ConnectError("reset")
        return httpx.Response(200, json={"results": [{"id": "W1"}]})

    assert make_client(handler).search_works("x") == [{"id": "W1"}]


def test_persistent_transport_error_is_raised():
    def handler(request):
        raise httpx.ConnectTimeout("slow")

    with pytest.raises(httpx.TransportError):
        make_client(handler).search_works("x")


def test_fetch_by_ids_batches_and_dedupes():
    filters = []

    def handler(request):
        filters.append(request.url.params["filter"])
        ids = request.url.params["filter"].split(":", 1)[1].split("|")
        return httpx.Response(200, json={"results": [{"id": i} for i in ids]})

    client = make_client(handler)
    ids = ["W1", "W2", "W1", "", "W3", "W4", "W5"]
    out = list(client.fetch_works_by_ids(ids, batch_size=2))
    assert [w["id"] for w in out] == ["W1", "W2", "W3", "W4", "W5"]
    assert filters == [
        "openalex_id:W1|W2", "openalex_id:W3|W4", "openalex_id:W5",
    ]


def test_fetch_by_ids_passes_select():
    seen = []

    def handler(request):
        seen.append(request.url.params["select"])
        return httpx.Response(200, json={"results": []})

    list(make_client(handler).fetch_works_by_ids(["W1"], select="id,counts_by_year"))
    assert seen == ["id,counts_by_year"]


def test_fetch_by_ids_empty_makes_no_requests():
    def handler(request):  # pragma: no cover - must not be called
        raise AssertionError("no request expected")

    assert list(make_client(handler).fetch_works_by_ids([])) == []


def test_context_manager_closes_client():
    with OpenAlexClient(base_url="https://x.test") as client:
        inner = client._client
    assert inner.is_closed

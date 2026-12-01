"""Open-access links and citation history endpoints (live database)."""
from __future__ import annotations

import pytest

LINK_KEYS = {"paper_id", "oa_url", "pdf_url", "is_oa", "venue", "doi"}


def test_links_shape(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}/links")
    assert resp.status_code == 200
    body = resp.json()
    assert LINK_KEYS <= body.keys()
    assert body["paper_id"] == real_paper_id
    assert body["is_oa"] in (True, False, None)


def test_links_unknown_paper_is_404(client):
    assert client.get("/papers/W0/links").status_code == 404


def test_links_agree_with_paper_detail_doi(client, real_paper_id):
    detail = client.get(f"/papers/{real_paper_id}").json()
    links = client.get(f"/papers/{real_paper_id}/links").json()
    assert links["doi"] == detail["doi"]


def test_citation_history_unknown_paper_is_404(client):
    assert client.get("/papers/W0/citation-history").status_code == 404


def test_citation_history_is_sorted_by_year(client, real_paper_id):
    resp = client.get(f"/papers/{real_paper_id}/citation-history")
    assert resp.status_code == 200
    points = resp.json()
    years = [p["year"] for p in points]
    assert years == sorted(years) and len(set(years)) == len(years)
    for p in points:
        assert p["cited_by_count"] >= 0


def test_some_paper_has_history_and_links(client):
    """After enrichment, at least one top paper should carry history and an OA flag."""
    items = client.get("/papers", params={"limit": 20}).json()["items"]
    with_history = [
        p for p in items
        if client.get(f"/papers/{p['paper_id']}/citation-history").json()
    ]
    if not with_history:
        pytest.skip("enrichment has not been run")
    flags = [client.get(f"/papers/{p['paper_id']}/links").json()["is_oa"] for p in with_history]
    assert any(f is not None for f in flags)


def test_enrichment_routes_do_not_shadow_paper_routes(client, real_paper_id):
    assert client.get(f"/papers/{real_paper_id}").status_code == 200
    assert client.get(f"/papers/{real_paper_id}/references").status_code == 200
    assert client.get(f"/papers/{real_paper_id}/graph").status_code in (200, 404)

"""Collections and notes CRUD lifecycle.

These tests write to the live database. The cleanup fixtures below remove every
collection and note created during a test, even when an assertion fails midway,
so the database is left exactly as it was found.
"""
from __future__ import annotations

import pytest


@pytest.fixture
def collection_cleanup(client):
    """Track created collection ids and delete them on teardown."""
    created: list[int] = []
    yield created
    for cid in created:
        client.delete(f"/collections/{cid}")


@pytest.fixture
def note_cleanup(client):
    """Track created note ids and delete them on teardown."""
    created: list[int] = []
    yield created
    for nid in created:
        client.delete(f"/notes/{nid}")


def test_collection_and_note_lifecycle(
    client, real_paper_id, collection_cleanup, note_cleanup
):
    # Create a collection.
    resp = client.post(
        "/collections",
        json={"name": "Test Collection", "description": "temporary"},
    )
    assert resp.status_code in (200, 201)
    collection = resp.json()
    cid = collection["collection_id"]
    collection_cleanup.append(cid)
    assert collection["name"] == "Test Collection"

    # Add a real paper to the collection.
    resp = client.post(f"/collections/{cid}/papers/{real_paper_id}")
    assert resp.status_code == 200

    # The collection detail now lists the paper.
    detail = client.get(f"/collections/{cid}").json()
    assert any(p["paper_id"] == real_paper_id for p in detail["papers"])
    assert detail["paper_count"] >= 1

    # Create a note for the same paper.
    resp = client.post(
        "/notes", json={"paper_id": real_paper_id, "content": "initial note"}
    )
    assert resp.status_code in (200, 201)
    note = resp.json()
    nid = note["note_id"]
    note_cleanup.append(nid)

    # The note shows up under the paper's notes.
    paper_notes = client.get(f"/papers/{real_paper_id}/notes").json()
    assert any(n["note_id"] == nid for n in paper_notes)

    # Update the note.
    resp = client.put(f"/notes/{nid}", json={"content": "revised note"})
    assert resp.status_code == 200
    assert resp.json()["content"] == "revised note"

    # Delete the note.
    assert client.delete(f"/notes/{nid}").status_code == 204

    # Remove the paper from the collection.
    resp = client.delete(f"/collections/{cid}/papers/{real_paper_id}")
    assert resp.status_code == 200
    assert not any(
        p["paper_id"] == real_paper_id for p in resp.json()["papers"]
    )

    # Delete the collection.
    assert client.delete(f"/collections/{cid}").status_code == 204
    assert client.get(f"/collections/{cid}").status_code == 404


def test_collection_detail_unknown_id_returns_404(client):
    resp = client.get("/collections/999999999")
    assert resp.status_code == 404

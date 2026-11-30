"""Checks for the stored programs in db/routines.sql (procedures, functions,
triggers) and that database errors come back as proper HTTP errors."""
from __future__ import annotations

import uuid

from app.db import call_proc, fetch_all, fetch_one


def _new_collection(client, name=None):
    resp = client.post("/collections", json={"name": name or f"test-{uuid.uuid4().hex[:8]}"})
    assert resp.status_code == 201
    return resp.json()


def test_shortest_path_is_a_real_chain(influential_papers):
    src, tgt = influential_papers[0], influential_papers[1]
    rows = call_proc("sp_shortest_citation_path", (src, tgt, 5))
    assert rows, "two influential papers should be connected within 5 hops"
    assert rows[0]["paper_id"] == src and rows[-1]["paper_id"] == tgt
    assert [r["step"] for r in rows] == list(range(len(rows)))
    # every consecutive pair must be an actual citation, in the direction the proc says
    for prev, cur in zip(rows, rows[1:]):
        assert cur["parent_id"] == prev["paper_id"]
        citing, cited = (prev, cur) if cur["parent_cites_child"] else (cur, prev)
        assert fetch_one(
            "SELECT 1 AS x FROM citations WHERE citing_paper_id = %s AND cited_paper_id = %s",
            (citing["paper_id"], cited["paper_id"]),
        )


def test_shortest_path_none_when_hops_too_small(influential_papers):
    src, tgt = influential_papers[0], influential_papers[1]
    direct = fetch_one(
        """SELECT 1 AS x FROM citations WHERE (citing_paper_id = %s AND cited_paper_id = %s)
           OR (citing_paper_id = %s AND cited_paper_id = %s)""",
        (src, tgt, tgt, src),
    )
    rows = call_proc("sp_shortest_citation_path", (src, tgt, 1))
    assert bool(rows) == bool(direct)


def test_reading_path_reads_cited_papers_first(influential_papers):
    target = influential_papers[0]
    rows = call_proc("sp_reading_path", (target, 10))
    assert rows[-1]["paper_id"] == target
    pos = {r["paper_id"]: r["step"] for r in rows}
    ids = list(pos)
    edges = fetch_all(
        f"""SELECT citing_paper_id, cited_paper_id FROM citations
            WHERE citing_paper_id IN ({",".join(["%s"] * len(ids))})
              AND cited_paper_id IN ({",".join(["%s"] * len(ids))})""",
        tuple(ids + ids),
    )
    for e in edges:
        # unless the two are in a citation cycle, the cited one comes first
        back = fetch_one(
            "SELECT 1 AS x FROM citations WHERE citing_paper_id = %s AND cited_paper_id = %s",
            (e["cited_paper_id"], e["citing_paper_id"]),
        )
        if not back:
            assert pos[e["cited_paper_id"]] < pos[e["citing_paper_id"]]


def test_h_index_matches_python(real_author_id):
    cites = sorted(
        (r["cited_by_count"] for r in fetch_all(
            """SELECT p.cited_by_count FROM paper_authors pa JOIN papers p ON p.paper_id = pa.paper_id
               WHERE pa.author_id = %s AND p.is_stub = 0""", (real_author_id,))),
        reverse=True,
    )
    expected = sum(1 for i, c in enumerate(cites, start=1) if c >= i)
    got = fetch_one("SELECT fn_author_h_index(%s) AS h", (real_author_id,))["h"]
    assert got == expected


def test_copy_collection_and_triggers(client, real_paper_id):
    original = _new_collection(client)
    cid = original["collection_id"]
    copy_id = None
    try:
        assert client.post(f"/collections/{cid}/papers/{real_paper_id}").status_code == 200

        resp = client.post(f"/collections/{cid}/copy", json={"name": original["name"] + "-copy"})
        assert resp.status_code == 201
        copy = resp.json()
        copy_id = copy["collection_id"]
        assert [p["paper_id"] for p in copy["papers"]] == [real_paper_id]

        # triggers wrote one log row per insert into collection_papers
        log = client.get("/collections/activity", params={"limit": 5}).json()
        assert {a["collection_id"] for a in log[:2]} == {cid, copy_id}
        assert all(a["action"] == "add_to_collection" for a in log[:2])

        # same name again -> UNIQUE(user_id, name) -> 409, and the transaction left nothing behind
        before = len(client.get("/collections").json())
        resp = client.post(f"/collections/{cid}/copy", json={"name": original["name"]})
        assert resp.status_code == 409
        assert len(client.get("/collections").json()) == before
    finally:
        client.delete(f"/collections/{cid}")
        if copy_id:
            client.delete(f"/collections/{copy_id}")


def test_blank_name_rejected_by_trigger_and_check(client):
    # passes pydantic (length 3) but the trigger trims it and the CHECK rejects ""
    resp = client.post("/collections", json={"name": "   "})
    assert resp.status_code == 422


def test_note_triggers_log_create_edit_delete(client, real_paper_id):
    note = client.post("/notes", json={"paper_id": real_paper_id, "content": "first"}).json()
    client.put(f"/notes/{note['note_id']}", json={"content": "second"})
    client.delete(f"/notes/{note['note_id']}")
    actions = [a["action"] for a in client.get("/collections/activity", params={"limit": 3}).json()]
    assert actions == ["note_deleted", "note_edited", "note_created"]

"""ingestion.enrich: the Enricher and the batch loop in run_enrichment."""
from __future__ import annotations

import contextlib

import httpx
import pytest

from ingestion import enrich


def parsed(pid="W1", venue=True, history=(("2020", 1),), affiliations=1):
    return {
        "paper_id": pid,
        "oa_url": "https://oa", "pdf_url": None, "is_oa": True,
        "venue": {"venue_id": "S1", "name": "Nature", "venue_type": "journal"} if venue else None,
        "counts_by_year": [{"year": int(y), "cited_by_count": c} for y, c in history],
        "author_affiliations": [
            ("A1", {"institution_id": "I1", "name": "MIT", "country_code": "US",
                    "institution_type": "education"})
        ][:affiliations],
    }


def test_non_stub_ids(make_conn):
    conn = make_conn(rows=[("W1",), ("W2",)])
    assert enrich.Enricher(conn).non_stub_ids() == ["W1", "W2"]
    assert conn.cur.closed


def test_apply_work_writes_everything(make_conn):
    conn = make_conn()
    e = enrich.Enricher(conn)
    e._apply_work(conn.cur, parsed())
    sqls = [s for s, _ in conn.cur.executed]
    assert any("INSERT INTO venues" in s for s in sqls)
    assert any("UPDATE papers" in s for s in sqls)
    assert any("DELETE FROM paper_citation_history" in s for s in sqls)
    assert any("INSERT INTO institutions" in s for s in sqls)
    assert any("UPDATE paper_authors" in s for s in sqls)
    assert conn.cur.many[0][1] == [("W1", 2020, 1)]
    assert e.stats["papers_updated"] == 1
    assert e.stats["history_rows"] == 1
    assert e.stats["authorships_updated"] == 1


def test_apply_work_without_venue_nulls_venue_id(make_conn):
    conn = make_conn()
    enrich.Enricher(conn)._apply_work(conn.cur, parsed(venue=False))
    update = [p for s, p in conn.cur.executed if s.lstrip().startswith("UPDATE papers")][0]
    assert update[3] is None
    assert not any("INSERT INTO venues" in s for s, _ in conn.cur.executed)


def test_apply_work_without_history_still_clears_old_rows(make_conn):
    conn = make_conn()
    e = enrich.Enricher(conn)
    e._apply_work(conn.cur, parsed(history=()))
    assert any("DELETE FROM paper_citation_history" in s for s, _ in conn.cur.executed)
    assert conn.cur.many == []
    assert e.stats["history_rows"] == 0


def test_apply_work_ignores_missing_paper_id(make_conn):
    conn = make_conn()
    enrich.Enricher(conn)._apply_work(conn.cur, parsed(pid=None))
    assert conn.cur.executed == []


def test_enrich_batch_commits(make_conn):
    conn = make_conn()
    work = {"id": "https://openalex.org/W1", "counts_by_year": []}
    enrich.Enricher(conn).enrich_batch([work, work])
    assert conn.commits == 1 and conn.rollbacks == 0 and conn.cur.closed


def test_enrich_batch_rolls_back_on_error(make_conn):
    conn = make_conn(fail_on="UPDATE papers")
    with pytest.raises(RuntimeError):
        enrich.Enricher(conn).enrich_batch([{"id": "https://openalex.org/W1"}])
    assert conn.rollbacks == 1 and conn.commits == 0


# --- run_enrichment --------------------------------------------------------

class FakeClient:
    """Stands in for OpenAlexClient; `script` maps a batch's first id to results or an error."""

    def __init__(self, script):
        self.script = script
        self.batches = []
        self.closed = False

    def fetch_works_by_ids(self, ids, batch_size, select):
        self.batches.append(list(ids))
        outcome = self.script.get(ids[0], [])
        if isinstance(outcome, Exception):
            raise outcome
        yield from outcome

    def close(self):
        self.closed = True


@pytest.fixture
def run_env(monkeypatch, make_conn):
    def setup(ids, script):
        conn = make_conn(rows=[(i,) for i in ids])
        client = FakeClient(script)

        @contextlib.contextmanager
        def get_connection():
            yield conn

        monkeypatch.setattr(enrich, "get_connection", get_connection)
        monkeypatch.setattr(enrich, "OpenAlexClient", lambda mailto=None: client)
        monkeypatch.setattr(enrich.time, "sleep", lambda s: None)
        return conn, client

    return setup


def test_run_enrichment_batches_by_fifty(run_env):
    ids = [f"W{i:03d}" for i in range(120)]
    conn, client = run_env(ids, {})
    stats = enrich.run_enrichment(verbose=False)
    assert [len(b) for b in client.batches] == [50, 50, 20]
    assert stats["works_missing"] == 120  # the fake returned nothing
    assert client.closed


def test_run_enrichment_respects_limit(run_env):
    conn, client = run_env([f"W{i:03d}" for i in range(120)], {})
    enrich.run_enrichment(limit=10, verbose=False)
    assert [len(b) for b in client.batches] == [10]


def test_failed_batch_is_skipped_not_fatal(run_env):
    ids = [f"W{i:03d}" for i in range(60)]
    work = {"id": "https://openalex.org/W050", "counts_by_year": []}
    conn, client = run_env(ids, {"W000": httpx.ConnectError("down"), "W050": [work]})
    stats = enrich.run_enrichment(verbose=False)
    assert stats["batches_failed"] == 1
    assert stats["papers_updated"] == 1
    assert stats["works_missing"] == 9  # 10 ids in the second batch, 1 returned


def test_runtime_error_batch_is_also_skipped(run_env):
    conn, client = run_env(["W1"], {"W1": RuntimeError("retries exhausted")})
    assert enrich.run_enrichment(verbose=False)["batches_failed"] == 1


def test_run_enrichment_closes_client_on_unexpected_error(monkeypatch, run_env):
    conn, client = run_env(["W1"], {"W1": KeyError("unexpected")})
    with pytest.raises(KeyError):
        enrich.run_enrichment(verbose=False)
    assert client.closed

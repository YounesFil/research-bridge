"""ingestion.dedupe duplicate grouping and merge SQL."""
from __future__ import annotations

import contextlib

import pytest

from ingestion import dedupe


def test_find_duplicate_groups_picks_first_id_as_keeper(monkeypatch):
    monkeypatch.setattr(
        dedupe, "fetch_all",
        lambda sql: [{"ids": "W9,W2,W5"}, {"ids": "W1,W3"}],
    )
    assert dedupe.find_duplicate_groups() == [("W9", ["W2", "W5"]), ("W1", ["W3"])]


def test_find_duplicate_groups_none(monkeypatch):
    monkeypatch.setattr(dedupe, "fetch_all", lambda sql: [])
    assert dedupe.find_duplicate_groups() == []


def test_group_query_only_considers_real_titled_papers(monkeypatch):
    captured = {}
    monkeypatch.setattr(dedupe, "fetch_all", lambda sql: captured.setdefault("sql", sql) and [])
    dedupe.find_duplicate_groups()
    sql = captured["sql"]
    assert "is_stub = 0" in sql and "title <> ''" in sql
    assert "ORDER BY cited_by_count DESC" in sql  # most-cited record is the keeper


@pytest.fixture
def conn(monkeypatch, make_conn):
    c = make_conn()

    @contextlib.contextmanager
    def get_connection():
        yield c

    monkeypatch.setattr(dedupe, "get_connection", get_connection)
    return c


def test_dedupe_repoints_edges_then_deletes_duplicates(monkeypatch, conn):
    monkeypatch.setattr(dedupe, "find_duplicate_groups", lambda: [("K", ["D1", "D2"])])
    assert dedupe.dedupe() == (1, 2)
    sqls = [s for s, _ in conn.cur.executed]
    assert len(sqls) == 6  # 3 statements per duplicate
    assert sqls[0].startswith("UPDATE IGNORE citations SET cited_paper_id")
    assert sqls[1].startswith("UPDATE IGNORE citations SET citing_paper_id")
    assert sqls[2].startswith("DELETE FROM papers")
    assert conn.cur.executed[2][1] == ("D1",)
    assert conn.commits == 1


def test_dry_run_changes_nothing(monkeypatch, conn):
    monkeypatch.setattr(dedupe, "find_duplicate_groups", lambda: [("K", ["D1"]), ("L", ["D2", "D3"])])
    assert dedupe.dedupe(dry_run=True) == (2, 3)
    assert conn.cur.executed == []
    assert conn.commits == 0


def test_no_groups_is_a_noop(monkeypatch, conn):
    monkeypatch.setattr(dedupe, "find_duplicate_groups", lambda: [])
    assert dedupe.dedupe() == (0, 0)
    assert conn.cur.executed == []


def test_main_reports_dry_run(monkeypatch, capsys):
    monkeypatch.setattr(dedupe, "dedupe", lambda dry_run: (2, 3))
    monkeypatch.setattr("sys.argv", ["dedupe", "--dry-run"])
    dedupe.main()
    assert "[dry-run] duplicate-title groups: 2; records to remove: 3" in capsys.readouterr().out


def test_main_reports_real_run(monkeypatch, capsys):
    monkeypatch.setattr(dedupe, "dedupe", lambda dry_run: (1, 1))
    monkeypatch.setattr("sys.argv", ["dedupe"])
    dedupe.main()
    out = capsys.readouterr().out
    assert "records removed: 1" in out and "[dry-run]" not in out

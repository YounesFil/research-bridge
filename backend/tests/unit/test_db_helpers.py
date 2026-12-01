"""app.db helpers against a fake connection pool."""
from __future__ import annotations

import pytest

from app import db


class Cur:
    def __init__(self, rows=None, results=None, lastrowid=0, rowcount=0):
        self.rows, self.results = rows or [], results or []
        self.lastrowid, self.rowcount = lastrowid, rowcount
        self.sql = None
        self.proc = None
        self.closed = False
        self.kwargs = None

    def execute(self, sql, params=()):
        self.sql = (sql, params)

    def fetchall(self):
        return self.rows

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def callproc(self, name, args):
        self.proc = (name, args)

    def stored_results(self):
        return self.results

    def close(self):
        self.closed = True


class Result:
    def __init__(self, cols, rows):
        self.column_names, self._rows = cols, rows

    def fetchall(self):
        return self._rows


class Conn:
    def __init__(self, cur):
        self.cur, self.commits, self.closed = cur, 0, False

    def cursor(self, **kwargs):
        self.cur.kwargs = kwargs
        return self.cur

    def commit(self):
        self.commits += 1

    def close(self):
        self.closed = True


@pytest.fixture
def conn(monkeypatch):
    def install(cur):
        c = Conn(cur)

        class Pool:
            def get_connection(self):
                return c

        monkeypatch.setattr(db, "_get_pool", lambda: Pool())
        return c
    return install


def test_fetch_all_uses_dict_cursor_and_returns_connection(conn):
    c = conn(Cur(rows=[{"a": 1}]))
    assert db.fetch_all("SELECT 1", (5,)) == [{"a": 1}]
    assert c.cur.kwargs == {"dictionary": True, "buffered": True}
    assert c.cur.sql == ("SELECT 1", (5,))
    assert c.cur.closed and c.closed


def test_fetch_all_defaults_params_to_empty_tuple(conn):
    c = conn(Cur())
    db.fetch_all("SELECT 1")
    assert c.cur.sql[1] == ()


def test_fetch_one(conn):
    conn(Cur(rows=[{"a": 1}, {"a": 2}]))
    assert db.fetch_one("SELECT") == {"a": 1}
    conn(Cur())
    assert db.fetch_one("SELECT") is None


def test_connection_returned_even_when_query_fails(conn):
    class Bad(Cur):
        def execute(self, sql, params=()):
            raise RuntimeError("bad sql")

    c = conn(Bad())
    with pytest.raises(RuntimeError):
        db.fetch_all("SELECT")
    assert c.cur.closed and c.closed


def test_call_proc_returns_last_result_set_as_dicts_and_commits(conn):
    cur = Cur(results=[Result(("x",), [(0,)]), Result(("step", "paper_id"), [(0, "A"), (1, "B")])])
    c = conn(cur)
    rows = db.call_proc("sp_x", ("A", "B"))
    assert rows == [{"step": 0, "paper_id": "A"}, {"step": 1, "paper_id": "B"}]
    assert cur.proc == ("sp_x", ("A", "B"))
    assert c.commits == 1 and c.closed


def test_call_proc_without_result_sets(conn):
    conn(Cur())
    assert db.call_proc("sp_noop") == []


def test_execute_returns_lastrowid_else_rowcount_and_commits(conn):
    c = conn(Cur(lastrowid=42, rowcount=1))
    assert db.execute("INSERT") == 42 and c.commits == 1
    c = conn(Cur(lastrowid=0, rowcount=3))
    assert db.execute("UPDATE") == 3


def test_pool_is_created_lazily_once(monkeypatch):
    created = []

    class FakePool:
        def __init__(self, **kwargs):
            created.append(kwargs)

    monkeypatch.setattr(db, "_pool", None)
    monkeypatch.setattr(db, "MySQLConnectionPool", FakePool)
    first = db._get_pool()
    assert db._get_pool() is first
    assert len(created) == 1
    assert created[0]["charset"] == "utf8mb4" and created[0]["autocommit"] is False
    assert created[0]["database"] == db.settings.db_name
    monkeypatch.setattr(db, "_pool", None)

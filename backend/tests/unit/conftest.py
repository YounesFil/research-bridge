"""Fixtures for the offline unit tests.

Nothing in tests/unit/ needs MySQL or the network: database helpers are
monkeypatched, HTTP is served by httpx.MockTransport, and connections are
replaced by the recording fakes below.
"""
from __future__ import annotations

import pytest


class FakeCursor:
    """Records executed SQL and serves canned rows."""

    def __init__(self, rows=None, rowcount=1):
        self.rows = rows or []
        self.rowcount = rowcount
        self.executed: list[tuple[str, object]] = []
        self.many: list[tuple[str, list]] = []
        self.procs: list[tuple[str, tuple]] = []
        self.closed = False

    def execute(self, sql, params=None):
        self.executed.append((sql, params))

    def executemany(self, sql, rows):
        self.many.append((sql, list(rows)))

    def callproc(self, name, args=()):
        self.procs.append((name, args))

    def fetchall(self):
        return list(self.rows)

    def close(self):
        self.closed = True


class FakeConn:
    def __init__(self, rows=None, rowcount=1, fail_on=None):
        self.cur = FakeCursor(rows, rowcount)
        self.commits = 0
        self.rollbacks = 0
        self.fail_on = fail_on  # substring of SQL that should raise

        if fail_on:
            original = self.cur.execute

            def execute(sql, params=None):
                if fail_on in sql:
                    raise RuntimeError("boom")
                original(sql, params)

            self.cur.execute = execute

    def cursor(self):
        return self.cur

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


@pytest.fixture
def fake_conn():
    return FakeConn()


@pytest.fixture
def make_conn():
    return FakeConn

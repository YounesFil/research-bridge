"""app.cache.ttl_cache."""
from __future__ import annotations

from app import cache
from app.cache import ttl_cache


def test_repeated_call_is_served_from_cache():
    calls = []

    @ttl_cache(60)
    def f(x):
        calls.append(x)
        return x * 2

    assert f(2) == 4
    assert f(2) == 4
    assert calls == [2]


def test_different_arguments_cached_separately():
    calls = []

    @ttl_cache(60)
    def f(x, y=0):
        calls.append((x, y))
        return x + y

    assert f(1) == 1
    assert f(2) == 2
    assert f(1, y=5) == 6
    assert f(1, y=5) == 6
    assert calls == [(1, 0), (2, 0), (1, 5)]


def test_entry_expires_after_ttl(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(cache.time, "monotonic", lambda: now[0])
    calls = []

    @ttl_cache(10)
    def f():
        calls.append(1)
        return len(calls)

    assert f() == 1
    now[0] = 109.9
    assert f() == 1
    now[0] = 110.0
    assert f() == 2


def test_cache_clear_forces_recompute():
    calls = []

    @ttl_cache(60)
    def f():
        calls.append(1)
        return len(calls)

    f()
    f.cache_clear()
    assert f() == 2


def test_exceptions_are_not_cached():
    state = {"n": 0}

    @ttl_cache(60)
    def f():
        state["n"] += 1
        if state["n"] == 1:
            raise ValueError("first call fails")
        return "ok"

    try:
        f()
    except ValueError:
        pass
    assert f() == "ok"


def test_wraps_preserves_metadata():
    @ttl_cache()
    def documented():
        """doc"""

    assert documented.__name__ == "documented"
    assert documented.__doc__ == "doc"
    assert cache.DEFAULT_TTL == 300.0

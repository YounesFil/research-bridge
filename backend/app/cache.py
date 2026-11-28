"""A small in-process TTL cache for read-only aggregate queries.

Intended for expensive, rarely-changing aggregations (dataset-wide GROUP BY
rollups) where a few minutes of staleness is acceptable. Not for user-specific
or frequently-mutated data.
"""
from __future__ import annotations

import threading
import time
from functools import wraps
from typing import Callable

DEFAULT_TTL = 300.0


def ttl_cache(seconds: float = DEFAULT_TTL) -> Callable:
    """Memoize a function's result per argument tuple for `seconds`."""

    def decorator(func: Callable) -> Callable:
        store: dict[tuple, tuple[float, object]] = {}
        lock = threading.Lock()

        @wraps(func)
        def wrapper(*args, **kwargs):
            key = (args, tuple(sorted(kwargs.items())))
            now = time.monotonic()
            with lock:
                cached = store.get(key)
                if cached is not None and now - cached[0] < seconds:
                    return cached[1]
            result = func(*args, **kwargs)
            with lock:
                store[key] = (now, result)
            return result

        wrapper.cache_clear = store.clear  # type: ignore[attr-defined]
        return wrapper

    return decorator

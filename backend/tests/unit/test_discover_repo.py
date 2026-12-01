"""Cosine-similarity search in app.repositories.discover (index injected, DB stubbed)."""
from __future__ import annotations

import json

import numpy as np
import pytest

from app.models import PaperSummary
from app.repositories import discover


def unit(*v):
    a = np.array(v, dtype=np.float32)
    return a / np.linalg.norm(a)


@pytest.fixture
def index(monkeypatch):
    def install(ids, vectors):
        monkeypatch.setattr(discover, "_index", discover._SimilarityIndex(ids, np.vstack(vectors)))
        monkeypatch.setattr(
            discover, "_summary_rows",
            lambda pids: {p: {"paper_id": p} for p in pids},
        )
        monkeypatch.setattr(
            discover, "summaries_for_rows",
            lambda rows: [PaperSummary(paper_id=r["paper_id"]) for r in rows],
        )
    yield install
    monkeypatch.setattr(discover, "_index", None)


def test_returns_nearest_first_and_excludes_self(index):
    index(["a", "b", "c", "d"], [unit(1, 0), unit(1, 0.1), unit(1, 1), unit(0, 1)])
    out = discover.similar_papers("a", 3)
    assert [i.paper_id for i in out] == ["b", "c", "d"]
    sims = [i.similarity for i in out]
    assert sims == sorted(sims, reverse=True)
    assert sims[0] == pytest.approx(0.995, abs=1e-3)
    assert sims[-1] == pytest.approx(0.0, abs=1e-6)


def test_limit_is_respected(index):
    index(["a", "b", "c", "d"], [unit(1, 0), unit(1, 0.1), unit(1, 1), unit(0, 1)])
    assert [i.paper_id for i in discover.similar_papers("a", 1)] == ["b"]


def test_limit_larger_than_corpus_returns_everything_else(index):
    index(["a", "b", "c"], [unit(1, 0), unit(1, 1), unit(0, 1)])
    assert len(discover.similar_papers("a", 50)) == 2


def test_unknown_paper_returns_empty(index):
    index(["a", "b"], [unit(1, 0), unit(0, 1)])
    assert discover.similar_papers("zzz", 5) == []


def test_single_paper_corpus_returns_empty(index):
    index(["a"], [unit(1, 0)])
    assert discover.similar_papers("a", 5) == []


def test_missing_artifacts_load_an_empty_index(monkeypatch, tmp_path):
    monkeypatch.setattr(discover, "_index", None)
    monkeypatch.setattr(discover, "_EMBEDDINGS_PATH", tmp_path / "nope.npy")
    monkeypatch.setattr(discover, "_IDS_PATH", tmp_path / "nope.json")
    idx = discover._get_index()
    assert idx.ids == [] and idx.embeddings.shape[0] == 0
    assert discover.similar_papers("a", 5) == []
    monkeypatch.setattr(discover, "_index", None)


def test_artifacts_are_loaded_once(monkeypatch, tmp_path):
    emb, ids = tmp_path / "e.npy", tmp_path / "i.json"
    np.save(emb, np.eye(3, dtype=np.float32))
    ids.write_text(json.dumps(["x", "y", "z"]))
    monkeypatch.setattr(discover, "_index", None)
    monkeypatch.setattr(discover, "_EMBEDDINGS_PATH", emb)
    monkeypatch.setattr(discover, "_IDS_PATH", ids)
    first = discover._get_index()
    assert first.row_of == {"x": 0, "y": 1, "z": 2}
    assert first.embeddings.dtype == np.float32
    assert discover._get_index() is first
    monkeypatch.setattr(discover, "_index", None)


def test_rows_missing_from_database_are_skipped(index, monkeypatch):
    index(["a", "b", "c"], [unit(1, 0), unit(1, 1), unit(0, 1)])
    monkeypatch.setattr(discover, "_summary_rows", lambda pids: {"c": {"paper_id": "c"}})
    assert [i.paper_id for i in discover.similar_papers("a", 5)] == ["c"]


def test_summary_rows_empty_skips_query(monkeypatch):
    monkeypatch.setattr(discover, "fetch_all", lambda *a: pytest.fail("no query expected"))
    assert discover._summary_rows([]) == {}


def test_research_map_builds_nodes_and_field_filter(monkeypatch):
    captured = {}

    def fake_fetch_all(sql, params):
        captured["sql"], captured["params"] = sql, params
        return [{"paper_id": "W1", "title": "T", "x": 1.5, "y": -2.0, "cluster": 3,
                 "cited_by_count": None, "field": "Physics"}]

    monkeypatch.setattr(discover, "fetch_all", fake_fetch_all)
    nodes = discover.research_map(10, "Physics")
    assert captured["params"] == ("Physics", 10)
    assert "tf.field_name = %s" in captured["sql"]
    assert nodes[0].cited_by_count == 0 and nodes[0].cluster == 3 and nodes[0].field == "Physics"

    discover.research_map(5)
    assert captured["params"] == (5,)
    assert "tf.field_name" not in captured["sql"]

"""Scoring and reading-path logic in app.services.recommend (repo stubbed)."""
from __future__ import annotations

import pytest

from app.models import PaperSummary
from app.services import recommend as svc


def S(pid, title=None, year=2000):
    return PaperSummary(paper_id=pid, title=title if title is not None else f"Paper {pid}",
                        publication_year=year)


@pytest.fixture
def repo(monkeypatch):
    def configure(co=None, shared=None, topic=None, direct=None, cited=None):
        monkeypatch.setattr(svc.repo, "co_citation_counts", lambda seeds: co or {})
        monkeypatch.setattr(svc.repo, "shared_reference_counts", lambda seeds: shared or {})
        monkeypatch.setattr(svc.repo, "topic_overlap_counts", lambda seeds: topic or {})
        monkeypatch.setattr(svc.repo, "direct_counts", lambda seeds: direct or {})
        monkeypatch.setattr(svc.repo, "cited_by_counts",
                            lambda ids: {i: (cited or {}).get(i, 0) for i in ids})
        monkeypatch.setattr(svc.repo, "summary_rows",
                            lambda ids: {i: {"paper_id": i} for i in ids})
        monkeypatch.setattr(svc, "summaries_for_rows", lambda rows: [S(r["paper_id"]) for r in rows])
    return configure


def test_no_candidates_returns_empty(repo):
    repo()
    assert svc._related_items(["A"], 10) == []


def test_weights_combine_and_normalize_to_top_score_one(repo):
    # X: 1*3 + 1*2 = 5, Y: 2*1 = 2, Z: 1*2 = 2
    repo(co={"X": 1}, shared={"X": 1}, topic={"Y": 2}, direct={"Z": 1})
    items = svc._related_items(["A"], 10)
    by_id = {i.paper_id: i for i in items}
    assert items[0].paper_id == "X" and by_id["X"].score == 1.0
    assert by_id["Y"].score == pytest.approx(0.4)
    assert by_id["Z"].score == pytest.approx(0.4)
    assert by_id["X"].reasons.co_citation == 1 and by_id["X"].reasons.shared_references == 1
    assert by_id["Y"].reasons.topic_overlap == 2 and by_id["Z"].reasons.direct == 1


def test_tie_broken_by_citation_count_then_id(repo):
    repo(topic={"B": 1, "C": 1, "D": 1}, cited={"B": 5, "C": 50, "D": 50})
    assert [i.paper_id for i in svc._related_items(["A"], 10)] == ["C", "D", "B"]


def test_limit_truncates_after_ranking(repo):
    repo(topic={"A1": 3, "A2": 2, "A3": 1})
    assert [i.paper_id for i in svc._related_items(["S"], 2)] == ["A1", "A2"]


def test_candidates_missing_from_summary_rows_are_dropped(repo, monkeypatch):
    repo(topic={"X": 2, "Y": 1})
    monkeypatch.setattr(svc.repo, "summary_rows", lambda ids: {"X": {"paper_id": "X"}})
    assert [i.paper_id for i in svc._related_items(["A"], 5)] == ["X"]


def test_recommendations_for_paper_unknown_is_none(monkeypatch):
    monkeypatch.setattr(svc.repo, "paper_exists", lambda pid: False)
    assert svc.recommendations_for_paper("nope", 5) is None


def test_recommendations_for_collection_paths(monkeypatch, repo):
    monkeypatch.setattr(svc.repo, "collection_exists", lambda cid: cid == 1)
    monkeypatch.setattr(svc.repo, "collection_paper_ids", lambda cid: [])
    assert svc.recommendations_for_collection(99, 5) is None
    assert svc.recommendations_for_collection(1, 5) == []  # exists but empty
    seen = {}
    repo(topic={"X": 1})
    monkeypatch.setattr(svc.repo, "collection_paper_ids", lambda cid: ["P1", "P2"])
    monkeypatch.setattr(svc.repo, "topic_overlap_counts",
                        lambda seeds: seen.setdefault("seeds", seeds) and {"X": 1})
    assert [i.paper_id for i in svc.recommendations_for_collection(1, 5)] == ["X"]
    assert seen["seeds"] == ["P1", "P2"]  # the whole collection is the seed set


# --- reading path ----------------------------------------------------------

@pytest.mark.parametrize(
    "title,expected",
    [(None, "the target paper"), ("  Short  ", "Short"), ("x" * 60, "x" * 60),
     ("y" * 80, "y" * 57 + "...")],
)
def test_short_title(title, expected):
    assert svc._short_title(title) == expected


def _path_env(monkeypatch, rows, target=None):
    target = target or S("T", title="Target Paper")
    monkeypatch.setattr(svc.repo, "paper_summary_row",
                        lambda pid: {"paper_id": pid} if pid == "T" else None)
    monkeypatch.setattr(svc.repo, "summary_rows", lambda ids: {i: {"paper_id": i} for i in ids})
    monkeypatch.setattr(svc, "summaries_for_rows",
                        lambda rs: [target if r["paper_id"] == "T" else S(r["paper_id"], year=1990)
                                    for r in rs])
    monkeypatch.setattr(svc, "call_proc", lambda name, args: rows)


def test_reading_path_unknown_paper_is_none(monkeypatch):
    monkeypatch.setattr(svc.repo, "paper_summary_row", lambda pid: None)
    assert svc.reading_path("nope", 10) is None


def test_reading_path_single_paper_has_no_references(monkeypatch):
    _path_env(monkeypatch, [{"paper_id": "T", "step": 1, "prereq_count": 0, "later_count": 0}])
    out = svc.reading_path("T", 10)
    assert len(out.steps) == 1 and out.steps[0].role == "target"
    assert "No imported references" in out.note


def test_reading_path_roles_and_reasons(monkeypatch):
    rows = [
        {"paper_id": "F1", "step": 1, "prereq_count": 0, "later_count": 2},
        {"paper_id": "F2", "step": 2, "prereq_count": 0, "later_count": 1},
        {"paper_id": "F3", "step": 3, "prereq_count": 0, "later_count": 0},
        {"paper_id": "M", "step": 4, "prereq_count": 1, "later_count": 1},
        {"paper_id": "T", "step": 5, "prereq_count": 2, "later_count": 0},
    ]
    _path_env(monkeypatch, rows)
    out = svc.reading_path("T", 10)
    assert [s.role for s in out.steps] == ["foundational"] * 3 + ["builds-on", "target"]
    assert out.steps[0].reason == "Foundational: cited by 2 later papers in this path."
    assert out.steps[1].reason == "Foundational: cited by 1 later paper in this path."
    assert out.steps[2].reason == "Foundational background for this path."
    assert out.steps[3].reason == "Builds on earlier work; published 1990."
    assert [s.step for s in out.steps] == [1, 2, 3, 4, 5]
    assert out.note.startswith("A 5-paper reading order")
    assert "Target Paper" in out.note


def test_reading_path_builds_on_without_year(monkeypatch):
    rows = [
        {"paper_id": "M", "step": 1, "prereq_count": 1, "later_count": 1},
        {"paper_id": "T", "step": 2, "prereq_count": 1, "later_count": 0},
    ]
    _path_env(monkeypatch, rows)
    monkeypatch.setattr(svc, "summaries_for_rows",
                        lambda rs: [S(r["paper_id"], year=None) for r in rs])
    assert svc.reading_path("T", 10).steps[0].reason == "Builds on earlier work in this path."


def test_reading_path_passes_max_papers_to_procedure(monkeypatch):
    seen = {}
    _path_env(monkeypatch, [{"paper_id": "T", "step": 1, "prereq_count": 0, "later_count": 0}])
    monkeypatch.setattr(svc, "call_proc",
                        lambda name, args: seen.update(name=name, args=args) or
                        [{"paper_id": "T", "step": 1, "prereq_count": 0, "later_count": 0}])
    svc.reading_path("T", 7)
    assert seen == {"name": "sp_reading_path", "args": ("T", 7)}

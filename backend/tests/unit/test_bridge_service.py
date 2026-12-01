"""app.services.bridge.find_bridge with the database layer stubbed out."""
from __future__ import annotations

import pytest

from app.models import PaperSummary
from app.services import bridge


def row(pid, year=2000, cites=1, title=None):
    return {"paper_id": pid, "title": title or f"Paper {pid}", "publication_year": year,
            "cited_by_count": cites, "is_stub": 0}


def summary(pid, **kw):
    return PaperSummary(paper_id=pid, title=f"Paper {pid}", publication_year=2000,
                        cited_by_count=kw.get("cites", 1))


@pytest.fixture
def stub(monkeypatch):
    """Configure papers, a path, shared refs and co-citations."""
    def configure(papers, path=(), shared=(), co=()):
        by_id = {r["paper_id"]: r for r in papers}
        monkeypatch.setattr(bridge, "fetch_one", lambda sql, params: by_id.get(params[0]))
        monkeypatch.setattr(bridge, "fetch_all",
                            lambda sql, params: [by_id[i] for i in params if i in by_id])
        monkeypatch.setattr(bridge, "_shortest_path", lambda s, t, n: list(path))
        monkeypatch.setattr(bridge, "_shared_references", lambda s, t, n: [summary(p) for p in shared])
        monkeypatch.setattr(bridge, "_co_citations", lambda s, t, n: [summary(p) for p in co])
        monkeypatch.setattr(bridge, "summaries_for_rows",
                            lambda rows: [summary(r["paper_id"]) for r in rows])
    return configure


def edges(out):
    return {(e.source, e.target) for e in out.graph.edges}


def roles(out):
    return {n.id: n.role for n in out.graph.nodes}


def test_unknown_source_or_target_returns_none(stub):
    stub([row("A")])
    assert bridge.find_bridge("A", "MISSING") is None
    assert bridge.find_bridge("MISSING", "A") is None


def test_no_connection_sets_message_and_found_false(stub):
    stub([row("A"), row("B")])
    out = bridge.find_bridge("A", "B")
    assert out.found is False
    assert out.path_length is None and out.path == []
    assert "No citation path" in out.message
    assert roles(out) == {"A": "source", "B": "target"}
    assert out.graph.edges == []


def test_direct_path_draws_edge_in_citation_direction(stub):
    path = [
        {"step": 0, "paper_id": "A", "parent_id": None, "parent_cites_child": None},
        {"step": 1, "paper_id": "B", "parent_id": "A", "parent_cites_child": 1},
    ]
    stub([row("A"), row("B")], path=path)
    out = bridge.find_bridge("A", "B")
    assert out.found and out.path_length == 1 and out.message is None
    assert edges(out) == {("A", "B")}
    assert [p.paper_id for p in out.path] == ["A", "B"]


def test_reverse_direction_edge_is_flipped(stub):
    path = [
        {"step": 0, "paper_id": "A", "parent_id": None, "parent_cites_child": None},
        {"step": 1, "paper_id": "M", "parent_id": "A", "parent_cites_child": 0},   # M cites A
        {"step": 2, "paper_id": "B", "parent_id": "M", "parent_cites_child": 1},   # M cites B
    ]
    stub([row("A"), row("M"), row("B")], path=path)
    out = bridge.find_bridge("A", "B")
    assert out.path_length == 2
    assert edges(out) == {("M", "A"), ("M", "B")}
    assert roles(out) == {"A": "source", "M": "path", "B": "target"}


def test_shared_references_add_bridge_nodes_and_edges(stub):
    stub([row("A"), row("B")], shared=["R1", "R2"])
    out = bridge.find_bridge("A", "B")
    assert out.found and out.path_length is None
    assert roles(out)["R1"] == "bridge"
    assert edges(out) == {("A", "R1"), ("B", "R1"), ("A", "R2"), ("B", "R2")}
    assert [p.paper_id for p in out.shared_references] == ["R1", "R2"]


def test_only_co_citations_still_counts_as_found(stub):
    stub([row("A"), row("B")], co=["C1"])
    out = bridge.find_bridge("A", "B")
    assert out.found is True and out.message is None
    assert [p.paper_id for p in out.co_citations] == ["C1"]


def test_path_node_is_not_duplicated_as_bridge(stub):
    path = [
        {"step": 0, "paper_id": "A", "parent_id": None, "parent_cites_child": None},
        {"step": 1, "paper_id": "R", "parent_id": "A", "parent_cites_child": 1},
        {"step": 2, "paper_id": "B", "parent_id": "R", "parent_cites_child": 0},
    ]
    stub([row("A"), row("R"), row("B")], path=path, shared=["R"])
    out = bridge.find_bridge("A", "B")
    ids = [n.id for n in out.graph.nodes]
    assert sorted(ids) == ["A", "B", "R"]
    assert roles(out)["R"] == "path"  # path role wins over bridge


def test_edges_are_deduplicated():
    e = bridge.GraphEdge
    assert bridge._dedupe_edges([e(source="a", target="b"), e(source="a", target="b"),
                                 e(source="b", target="a")]) == [
        e(source="a", target="b"), e(source="b", target="a")]


def test_rows_for_ids_empty_skips_query(monkeypatch):
    monkeypatch.setattr(bridge, "fetch_all", lambda *a: pytest.fail("no query expected"))
    assert bridge._rows_for_ids([]) == {}


def test_node_from_row_handles_nulls():
    node = bridge._node_from_row({"paper_id": "X", "title": None, "publication_year": None,
                                  "cited_by_count": None, "is_stub": 1}, "path")
    assert node.cited_by_count == 0 and node.is_stub is True and node.label is None


def test_shortest_path_calls_the_stored_procedure(monkeypatch):
    calls = []
    monkeypatch.setattr(bridge, "call_proc", lambda name, args: calls.append((name, args)) or [])
    bridge._shortest_path("A", "B", 4)
    assert calls == [("sp_shortest_citation_path", ("A", "B", 4))]

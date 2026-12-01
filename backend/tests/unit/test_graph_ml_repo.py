"""Adamic-Adar link prediction in app.repositories.graph_ml, on a tiny in-memory graph."""
from __future__ import annotations

import math

import pytest

from app.models import PaperSummary
from app.repositories import graph_ml as g


class Graph:
    """Undirected view over directed (citing, cited) edges, feeding the repo's helpers."""

    def __init__(self, edges, papers=None):
        self.edges = edges
        self.papers = papers or {}
        self.adj: dict[str, set[str]] = {}
        for a, b in edges:
            self.adj.setdefault(a, set()).add(b)
            self.adj.setdefault(b, set()).add(a)

    def target_neighbors(self, pid):
        refs = {b for a, b in self.edges if a == pid}
        citers = {a for a, b in self.edges if b == pid}
        return refs | citers, refs

    def adjacency(self, seeds):
        return {s: set(self.adj.get(s, ())) for s in seeds}

    def degrees(self, ids):
        return {i: len(self.adj.get(i, ())) for i in ids}

    def summary_rows(self, ids):
        out = {}
        for i in ids:
            p = self.papers.get(i, {})
            out[i] = {"paper_id": i, "title": f"P{i}", "publication_year": 2000,
                      "cited_by_count": p.get("cites", 0), "is_stub": p.get("stub", 0)}
        return out


@pytest.fixture
def use(monkeypatch):
    def install(edges, papers=None):
        graph = Graph(edges, papers)
        monkeypatch.setattr(g, "_target_neighbors", graph.target_neighbors)
        monkeypatch.setattr(g, "_adjacency", graph.adjacency)
        monkeypatch.setattr(g, "_degrees", graph.degrees)
        monkeypatch.setattr(g, "_summary_rows", graph.summary_rows)
        monkeypatch.setattr(
            g, "summaries_for_rows",
            lambda rows: [PaperSummary(paper_id=r["paper_id"], title=r["title"],
                                       cited_by_count=r["cited_by_count"], is_stub=bool(r["is_stub"]))
                          for r in rows],
        )
        return graph
    return install


def test_isolated_paper_has_no_suggestions(use):
    use([("X", "Y")])
    assert g.suggested_citations("T", 5) == []


def test_two_hop_candidate_scored_with_adamic_adar(use):
    # T - N1 - C and T - N2 - C ; N1 has degree 2, N2 has degree 3 (extra leaf L)
    use([("T", "N1"), ("N1", "C"), ("T", "N2"), ("N2", "C"), ("N2", "L")])
    out = g.suggested_citations("T", 5)
    by_id = {s.paper_id: s for s in out}
    assert by_id["C"].common_neighbors == 2
    assert by_id["C"].score == pytest.approx(1 / math.log(2) + 1 / math.log(3), abs=1e-6)
    assert by_id["L"].common_neighbors == 1
    assert by_id["L"].score == pytest.approx(1 / math.log(3), abs=1e-6)
    assert [s.paper_id for s in out] == ["C", "L"]


def test_existing_neighbors_references_and_target_are_excluded(use):
    # T cites N1 and N2; N1 and N2 cite each other -> neither is a candidate
    use([("T", "N1"), ("T", "N2"), ("N1", "N2"), ("N2", "T")])
    assert g.suggested_citations("T", 5) == []


def test_stubs_are_dropped(use):
    use([("T", "N"), ("N", "C"), ("N", "S")], papers={"S": {"stub": 1}})
    assert [s.paper_id for s in g.suggested_citations("T", 5)] == ["C"]


def test_hub_shared_neighbor_carries_less_weight_than_selective_one(use):
    # C1 reached via a degree-2 neighbour, C2 via a high-degree hub
    edges = [("T", "SEL"), ("SEL", "C1"), ("T", "HUB"), ("HUB", "C2")]
    edges += [("HUB", f"x{i}") for i in range(8)]
    use(edges)
    scores = {s.paper_id: s.score for s in g.suggested_citations("T", 20)}
    assert scores["C1"] > scores["C2"]


def test_common_neighbor_of_degree_one_adds_no_weight(use):
    # T's only neighbour is a leaf with degree 1 -> weight 0, nothing reachable anyway
    use([("T", "N")])
    assert g.suggested_citations("T", 5) == []


def test_ties_broken_by_citation_count_then_id(use):
    use([("T", "N"), ("N", "A"), ("N", "B"), ("N", "C")],
        papers={"A": {"cites": 1}, "B": {"cites": 9}, "C": {"cites": 9}})
    assert [s.paper_id for s in g.suggested_citations("T", 5)] == ["B", "C", "A"]


def test_limit(use):
    use([("T", "N")] + [("N", f"c{i}") for i in range(6)])
    assert len(g.suggested_citations("T", 3)) == 3


def test_seed_cap_prefers_low_degree_neighbors(use, monkeypatch):
    monkeypatch.setattr(g, "_MAX_SEEDS", 2)
    # three neighbours: LOW1 (deg 2), LOW2 (deg 2), BIG (deg 6); only the low ones expand
    edges = [("T", "LOW1"), ("LOW1", "c1"), ("T", "LOW2"), ("LOW2", "c2"), ("T", "BIG")]
    edges += [("BIG", f"b{i}") for i in range(5)]
    use(edges)
    ids = {s.paper_id for s in g.suggested_citations("T", 50)}
    assert ids == {"c1", "c2"}


def test_candidate_cap(use, monkeypatch):
    monkeypatch.setattr(g, "_MAX_CANDIDATES", 2)
    use([("T", "N")] + [("N", f"c{i}") for i in range(6)])
    assert len(g.suggested_citations("T", 50)) == 2


def test_influential_maps_rows(monkeypatch):
    rows = [
        {"paper_id": "A", "title": "A", "publication_year": 2000, "cited_by_count": 5,
         "is_stub": 0, "pagerank": 0.2, "rank_position": 1},
        {"paper_id": "B", "title": "B", "publication_year": 2001, "cited_by_count": 3,
         "is_stub": 0, "pagerank": 0.1, "rank_position": 2},
    ]
    seen = {}
    monkeypatch.setattr(g, "fetch_all", lambda sql, params: seen.setdefault("p", params) and rows)
    monkeypatch.setattr(g, "summaries_for_rows",
                        lambda rs: [PaperSummary(paper_id=r["paper_id"]) for r in rs])
    out = g.influential(2)
    assert seen["p"] == (2,)
    assert [(i.paper_id, i.rank, i.pagerank) for i in out] == [("A", 1, 0.2), ("B", 2, 0.1)]


def test_placeholders():
    assert g._placeholders(["a", "b", "c"]) == "%s,%s,%s"

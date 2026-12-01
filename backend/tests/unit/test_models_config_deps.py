"""Pydantic models, settings defaults and the placeholder auth dependency."""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from app import deps
from app.config import Settings
from app.models import GraphEdge, GraphNode, GraphOut, PaperDetail, PaperSummary


def test_paper_summary_defaults_are_independent_lists():
    a, b = PaperSummary(paper_id="1"), PaperSummary(paper_id="2")
    a.authors.append("x")
    assert b.authors == [] and a.cited_by_count == 0 and a.is_stub is False


def test_paper_summary_requires_id():
    with pytest.raises(ValidationError):
        PaperSummary()


def test_paper_detail_inherits_summary_fields():
    d = PaperDetail(paper_id="1", title="T", reference_count=2)
    assert d.title == "T" and d.reference_count == 2 and d.topics == [] and d.abstract is None


def test_graph_models_round_trip():
    out = GraphOut(nodes=[GraphNode(id="a", role="center")], edges=[GraphEdge(source="a", target="b")])
    assert GraphOut.model_validate(out.model_dump()) == out


def test_current_user_is_the_seeded_demo_user():
    assert deps.current_user_id() == deps.DEMO_USER_ID == 1


def test_settings_defaults(monkeypatch):
    for var in ["DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD", "API_PORT"]:
        monkeypatch.delenv(var, raising=False)
    s = Settings(_env_file=None)
    assert (s.db_host, s.db_port, s.db_name, s.db_user) == ("localhost", 3306, "research_bridge", "rb_app")
    assert s.openalex_base_url == "https://api.openalex.org"
    assert s.api_host == "127.0.0.1" and s.api_port == 8000


def test_settings_read_environment(monkeypatch):
    monkeypatch.setenv("DB_HOST", "db.internal")
    monkeypatch.setenv("DB_PORT", "3307")
    s = Settings(_env_file=None)
    assert s.db_host == "db.internal" and s.db_port == 3307


def test_settings_ignore_unknown_variables(tmp_path):
    env = tmp_path / ".env"
    env.write_text("SOMETHING_ELSE=1\nDB_NAME=other\n")
    assert Settings(_env_file=env).db_name == "other"

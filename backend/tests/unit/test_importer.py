"""ingestion.importer.Importer against a recording fake connection."""
from __future__ import annotations

import pytest

from ingestion.importer import Importer


def norm(pid="W1", refs=(), authors=(), topics=()):
    return {
        "paper": {"paper_id": pid, "title": "T", "doi": None, "publication_year": 2020,
                  "abstract": None, "cited_by_count": 3},
        "authors": list(authors),
        "topics": list(topics),
        "references": list(refs),
    }


def sql_of(conn, needle):
    return [(s, p) for s, p in conn.cur.executed if needle in s]


def test_load_known_ids_and_stub_ids(make_conn):
    conn = make_conn(rows=[("W1",), ("W2",)])
    imp = Importer(conn)
    assert imp.load_known_ids() == {"W1", "W2"}
    assert imp.stub_ids() == ["W1", "W2"]
    assert conn.cur.closed


def test_import_full_commits_and_counts(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    known: set[str] = set()
    author = {"author_id": "A1", "name": "Ada", "orcid": None, "position": 1}
    topic = {"topic_id": "T1", "name": "n", "subfield_id": 1, "subfield_name": "s",
             "field_id": 2, "field_name": "f", "domain_id": 3, "domain_name": "d", "score": 0.5}
    imp.import_full(norm(refs=["W2", "W3"], authors=[author], topics=[topic]), known)

    assert conn.commits == 1 and conn.rollbacks == 0
    assert known == {"W1", "W2", "W3"}
    assert imp.stats == {"papers_full": 1, "papers_stub": 2, "citations": 2,
                         "authors": 1, "topics": 1}
    assert conn.cur.procs[0][0] == "sp_upsert_topic"
    assert len(sql_of(conn, "INSERT IGNORE INTO citations")) == 2


def test_full_paper_is_not_a_stub_and_stubs_are(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    imp.import_full(norm(refs=["W2"]), set())
    papers = sql_of(conn, "INSERT INTO papers")
    assert papers[0][1]["is_stub"] == 0 and papers[0][1]["ingested_at"] is not None
    assert papers[1][1]["paper_id"] == "W2"
    assert papers[1][1]["is_stub"] == 1 and papers[1][1]["ingested_at"] is None


def test_known_references_do_not_become_stubs(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    imp.import_full(norm(refs=["W2"]), {"W2"})
    assert imp.stats["papers_stub"] == 0
    assert imp.stats["citations"] == 1


def test_unknown_references_skipped_when_stubs_disabled(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    imp.import_full(norm(refs=["W2", "W9"]), {"W2"}, add_new_stubs=False)
    assert imp.stats["papers_stub"] == 0
    assert imp.stats["citations"] == 1
    cited = [p[1] for p in sql_of(conn, "INSERT IGNORE INTO citations")]
    assert cited == [("W1", "W2")]


def test_self_reference_is_ignored(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    imp.import_full(norm(refs=["W1"]), set())
    assert imp.stats["citations"] == 0
    assert not sql_of(conn, "INSERT IGNORE INTO citations")


def test_duplicate_edge_is_not_counted(make_conn):
    conn = make_conn(rowcount=0)  # INSERT IGNORE affected no rows
    imp = Importer(conn)
    imp.import_full(norm(refs=["W2"]), {"W2"})
    assert imp.stats["citations"] == 0


def test_paper_without_id_is_skipped(make_conn):
    conn = make_conn()
    imp = Importer(conn)
    imp.import_full(norm(pid=None), set())
    assert conn.cur.executed == [] and conn.commits == 0
    assert imp.stats["papers_full"] == 0


def test_failure_rolls_back_and_reraises(make_conn):
    conn = make_conn(fail_on="INSERT IGNORE INTO citations")
    imp = Importer(conn)
    with pytest.raises(RuntimeError):
        imp.import_full(norm(refs=["W2"]), set())
    assert conn.rollbacks == 1 and conn.commits == 0
    assert conn.cur.closed


def test_upsert_sql_never_downgrades_a_full_paper(make_conn):
    """The upsert must keep real data over stub NULLs (guards a regression in the SQL)."""
    conn = make_conn()
    Importer(conn).import_full(norm(), set())
    sql = sql_of(conn, "INSERT INTO papers")[0][0]
    assert "COALESCE(VALUES(title), title)" in sql
    assert "LEAST(is_stub, VALUES(is_stub))" in sql
    assert "GREATEST(cited_by_count" in sql

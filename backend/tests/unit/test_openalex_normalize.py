"""Pure normalization helpers in ingestion.openalex_client."""
from __future__ import annotations

import pytest

from ingestion.openalex_client import (
    _clip,
    normalize_work,
    parse_enrichment,
    reconstruct_abstract,
    short_id,
)


# --- short_id / _clip / reconstruct_abstract ------------------------------

@pytest.mark.parametrize(
    "value,expected",
    [
        ("https://openalex.org/W123", "W123"),
        ("https://orcid.org/0000-0001-2345-6789", "0000-0001-2345-6789"),
        ("W9", "W9"),
        (None, None),
        ("", None),
    ],
)
def test_short_id(value, expected):
    assert short_id(value) == expected


@pytest.mark.parametrize(
    "value,max_len,expected",
    [
        (None, 5, None),
        ("", 5, None),
        ("   ", 5, None),
        ("  hello  ", 10, "hello"),
        ("abcdefgh", 3, "abc"),
    ],
)
def test_clip(value, max_len, expected):
    assert _clip(value, max_len) == expected


def test_reconstruct_abstract_orders_by_position():
    inverted = {"world": [1], "Hello": [0], "again": [2, 4], "hello": [3]}
    assert reconstruct_abstract(inverted) == "Hello world again hello again"


@pytest.mark.parametrize("empty", [None, {}, {"word": []}])
def test_reconstruct_abstract_empty(empty):
    assert reconstruct_abstract(empty) is None


def test_reconstruct_abstract_truncates_to_column_limit():
    huge = {"a" * 100: list(range(1000))}
    assert len(reconstruct_abstract(huge)) == 60000


# --- normalize_work --------------------------------------------------------

def _topic(tid="T1", sub=11, field=22, domain=33):
    return {
        "id": f"https://openalex.org/{tid}",
        "display_name": f"topic {tid}",
        "score": 0.9,
        "subfield": {"id": f"https://openalex.org/subfields/{sub}", "display_name": "sub"},
        "field": {"id": f"https://openalex.org/fields/{field}", "display_name": "field"},
        "domain": {"id": f"https://openalex.org/domains/{domain}", "display_name": "domain"},
    }


def _work(**overrides):
    work = {
        "id": "https://openalex.org/W1",
        "title": "A Title",
        "doi": "https://doi.org/10.1/abc",
        "publication_year": 2020,
        "cited_by_count": 7,
        "abstract_inverted_index": {"Hi": [0], "there": [1]},
        "authorships": [
            {"author": {"id": "https://openalex.org/A1", "display_name": "Ada",
                        "orcid": "https://orcid.org/0000-0001"}},
            {"author": {"id": "https://openalex.org/A2", "display_name": None}},
        ],
        "topics": [_topic()],
        "referenced_works": ["https://openalex.org/W2", "https://openalex.org/W3"],
    }
    work.update(overrides)
    return work


def test_normalize_full_work():
    norm = normalize_work(_work())
    assert norm["paper"] == {
        "paper_id": "W1",
        "title": "A Title",
        "doi": "10.1/abc",
        "publication_year": 2020,
        "abstract": "Hi there",
        "cited_by_count": 7,
    }
    assert norm["authors"][0] == {
        "author_id": "A1", "name": "Ada", "orcid": "0000-0001", "position": 1,
    }
    assert norm["authors"][1]["name"] == "Unknown"
    assert norm["authors"][1]["orcid"] is None
    assert norm["authors"][1]["position"] == 2
    assert norm["references"] == ["W2", "W3"]
    topic = norm["topics"][0]
    assert (topic["topic_id"], topic["subfield_id"], topic["field_id"], topic["domain_id"]) == (
        "T1", 11, 22, 33,
    )
    assert topic["score"] == 0.9


def test_normalize_handles_missing_optional_fields():
    norm = normalize_work({"id": "https://openalex.org/W5"})
    assert norm["paper"]["paper_id"] == "W5"
    assert norm["paper"]["title"] is None
    assert norm["paper"]["abstract"] is None
    assert norm["paper"]["cited_by_count"] == 0
    assert norm["authors"] == [] and norm["topics"] == [] and norm["references"] == []


def test_normalize_null_cited_by_count_becomes_zero():
    assert normalize_work(_work(cited_by_count=None))["paper"]["cited_by_count"] == 0


def test_normalize_bare_doi_prefix_becomes_none():
    assert normalize_work(_work(doi="https://doi.org/"))["paper"]["doi"] is None
    assert normalize_work(_work(doi=None))["paper"]["doi"] is None


def test_authorship_without_author_id_is_skipped_but_positions_keep_counting():
    work = _work(authorships=[
        {"author": {"display_name": "No Id"}},
        {"author": {"id": "https://openalex.org/A9", "display_name": "Kept"}},
        {"author": None},
    ])
    authors = normalize_work(work)["authors"]
    assert [a["author_id"] for a in authors] == ["A9"]
    assert authors[0]["position"] == 2


@pytest.mark.parametrize("missing", ["subfield", "field", "domain"])
def test_incomplete_topic_hierarchy_is_skipped(missing):
    topic = _topic()
    topic[missing] = {}
    assert normalize_work(_work(topics=[topic, _topic("T2")]))["topics"][0]["topic_id"] == "T2"
    assert len(normalize_work(_work(topics=[topic]))["topics"]) == 0


def test_topic_without_id_is_skipped():
    topic = _topic()
    topic["id"] = None
    assert normalize_work(_work(topics=[topic]))["topics"] == []


def test_empty_references_are_dropped():
    work = _work(referenced_works=["https://openalex.org/W2", "", None])
    assert normalize_work(work)["references"] == ["W2"]


# --- parse_enrichment ------------------------------------------------------

def _enrich_work(**overrides):
    work = {
        "id": "https://openalex.org/W1",
        "open_access": {"oa_url": "https://oa.example/p", "is_oa": True},
        "primary_location": {
            "pdf_url": "https://pub.example/p.pdf",
            "source": {"id": "https://openalex.org/S1", "display_name": "Nature", "type": "journal"},
        },
        "best_oa_location": {"pdf_url": "https://repo.example/p.pdf"},
        "counts_by_year": [
            {"year": 2021, "cited_by_count": 5},
            {"year": 2020, "cited_by_count": 2},
            {"year": None, "cited_by_count": 1},
            {"year": 2019, "cited_by_count": None},
        ],
        "authorships": [
            {
                "author": {"id": "https://openalex.org/A1"},
                "institutions": [
                    {"id": "https://openalex.org/I1", "display_name": "MIT",
                     "country_code": "US", "type": "education"},
                    {"id": "https://openalex.org/I2", "display_name": "Second"},
                ],
            },
            {"author": {"id": "https://openalex.org/A2"}, "institutions": []},
            {"author": {"id": "https://openalex.org/A3"},
             "institutions": [{"id": None, "display_name": "No id"}]},
            {"author": {}, "institutions": [{"id": "https://openalex.org/I3", "display_name": "x"}]},
        ],
    }
    work.update(overrides)
    return work


def test_parse_enrichment_full():
    data = parse_enrichment(_enrich_work())
    assert data["paper_id"] == "W1"
    assert data["oa_url"] == "https://oa.example/p"
    assert data["is_oa"] is True
    assert data["pdf_url"] == "https://pub.example/p.pdf"  # primary wins over best_oa
    assert data["venue"] == {"venue_id": "S1", "name": "Nature", "venue_type": "journal"}
    assert data["counts_by_year"] == [
        {"year": 2021, "cited_by_count": 5},
        {"year": 2020, "cited_by_count": 2},
    ]
    # only the first institution is kept; incomplete ones and anonymous authors are skipped
    assert data["author_affiliations"] == [
        ("A1", {"institution_id": "I1", "name": "MIT", "country_code": "US",
                "institution_type": "education"}),
    ]


def test_parse_enrichment_pdf_falls_back_to_best_oa():
    work = _enrich_work(primary_location={"source": None})
    assert parse_enrichment(work)["pdf_url"] == "https://repo.example/p.pdf"
    assert parse_enrichment(work)["venue"] is None


def test_parse_enrichment_venue_requires_id_and_name():
    work = _enrich_work(primary_location={"source": {"id": "https://openalex.org/S1"}})
    assert parse_enrichment(work)["venue"] is None


def test_parse_enrichment_handles_all_nulls():
    data = parse_enrichment({"id": "https://openalex.org/W7", "open_access": None,
                             "primary_location": None, "best_oa_location": None,
                             "counts_by_year": None, "authorships": None})
    assert data == {
        "paper_id": "W7", "oa_url": None, "pdf_url": None, "is_oa": None,
        "venue": None, "counts_by_year": [], "author_affiliations": [],
    }


def test_parse_enrichment_clips_long_strings():
    work = _enrich_work(open_access={"oa_url": "x" * 2000, "is_oa": False})
    data = parse_enrichment(work)
    assert len(data["oa_url"]) == 1000
    assert data["is_oa"] is False

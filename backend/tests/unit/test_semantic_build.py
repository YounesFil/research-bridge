"""Pure pipeline stages of semantic.build (embeddings, clustering, layout)."""
from __future__ import annotations

import json

import numpy as np
import pytest

from semantic import build

pytestmark = pytest.mark.filterwarnings("ignore")

TOPICS = {
    "bio": "gene protein cell dna rna sequencing expression genome",
    "astro": "galaxy star telescope orbit planet cosmic redshift nebula",
    "law": "court statute contract judge plaintiff appeal liability verdict",
}


@pytest.fixture(scope="module")
def corpus():
    docs, labels = [], []
    for label, words in TOPICS.items():
        vocab = words.split()
        for i in range(8):
            docs.append(" ".join(vocab[(i + j) % len(vocab)] for j in range(6)) + f" {label} study")
            labels.append(label)
    return docs, labels


@pytest.fixture(scope="module")
def embeddings(corpus):
    return build._build_embeddings(corpus[0])


def test_embeddings_are_float32_and_unit_length(embeddings, corpus):
    assert embeddings.dtype == np.float32
    assert embeddings.shape[0] == len(corpus[0])
    assert embeddings.shape[1] <= build.SVD_COMPONENTS
    assert np.allclose(np.linalg.norm(embeddings, axis=1), 1.0, atol=1e-4)


def test_embeddings_are_deterministic(corpus, embeddings):
    assert np.allclose(build._build_embeddings(corpus[0]), embeddings)


def test_same_topic_papers_are_more_similar_than_cross_topic(embeddings, corpus):
    labels = np.array(corpus[1])
    sims = embeddings @ embeddings.T
    same = sims[np.ix_(labels == "bio", labels == "bio")]
    cross = sims[np.ix_(labels == "bio", labels == "law")]
    assert same.mean() > cross.mean()


def test_cluster_labels_cover_documents_and_are_deterministic(embeddings, monkeypatch):
    monkeypatch.setattr(build, "N_CLUSTERS", 3)
    first, second = build._cluster(embeddings), build._cluster(embeddings)
    assert len(first) == len(embeddings)
    assert set(first) <= {0, 1, 2}
    assert (first == second).all()


def test_layout_is_scaled_into_coordinate_range(embeddings):
    coords = build._layout(embeddings)
    assert coords.shape == (len(embeddings), 2)
    assert coords.min() >= -build.COORD_RANGE - 1e-6
    assert coords.max() <= build.COORD_RANGE + 1e-6
    assert coords[:, 0].min() == pytest.approx(-build.COORD_RANGE)
    assert coords[:, 0].max() == pytest.approx(build.COORD_RANGE)


def test_save_artifacts_round_trip(tmp_path, monkeypatch):
    monkeypatch.setattr(build, "_ARTIFACTS_DIR", tmp_path / "nested")
    monkeypatch.setattr(build, "_EMBEDDINGS_PATH", tmp_path / "nested" / "embeddings.npy")
    monkeypatch.setattr(build, "_IDS_PATH", tmp_path / "nested" / "ids.json")
    emb = np.eye(3, dtype=np.float32)
    build._save_artifacts(["a", "b", "c"], emb)
    assert np.array_equal(np.load(tmp_path / "nested" / "embeddings.npy"), emb)
    assert json.loads((tmp_path / "nested" / "ids.json").read_text()) == ["a", "b", "c"]


def test_load_corpus_joins_title_and_abstract(monkeypatch):
    monkeypatch.setattr(build, "fetch_all", lambda sql: [
        {"paper_id": "W1", "title": "Title", "abstract": "Body"},
        {"paper_id": "W2", "title": None, "abstract": "Only abstract"},
    ])
    ids, docs = build._load_corpus()
    assert ids == ["W1", "W2"] and docs == ["Title Body", "Only abstract"]


def test_committed_artifacts_are_consistent():
    """The committed embeddings and id list must describe the same papers."""
    emb = np.load(build._EMBEDDINGS_PATH)
    ids = json.loads(build._IDS_PATH.read_text())
    assert emb.shape[0] == len(ids) == len(set(ids))
    norms = np.linalg.norm(emb, axis=1)
    # A paper whose text has no in-vocabulary terms embeds to the zero vector (its
    # similarity to everything is 0, which is harmless); every other row is unit length.
    nonzero = norms > 0
    assert nonzero.mean() > 0.99
    assert np.allclose(norms[nonzero], 1.0, atol=1e-3)

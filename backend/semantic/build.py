"""Precompute content-based semantic artifacts for ResearchBridge.

Run from the backend directory with the project virtual environment:

    .venv\\Scripts\\python.exe -m semantic.build

The pipeline reads every non-stub paper that has an abstract, builds an LSA
embedding of its title and abstract (TF-IDF followed by truncated SVD, then L2
normalization), and derives two products from those embeddings:

  * a dense NxD matrix and its paper-id row order, saved under
    ``semantic/artifacts`` for fast cosine-similarity queries at request time; and
  * a 2D layout plus a KMeans cluster label per paper, upserted into the
    ``paper_map`` table so the research map can be served by one SQL query.

Every stage is seeded with a fixed ``random_state`` so repeated runs over the
same corpus produce identical artifacts.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from sklearn.cluster import KMeans
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.manifold import TSNE
from sklearn.preprocessing import normalize

from app.db import fetch_all, get_connection

# --- configuration --------------------------------------------------------

RANDOM_STATE = 42
SVD_COMPONENTS = 128
N_CLUSTERS = 12
MAX_FEATURES = 20000
MIN_DF = 2
COORD_RANGE = 100.0  # 2D coordinates are scaled per axis into [-100, 100]

_ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
_EMBEDDINGS_PATH = _ARTIFACTS_DIR / "embeddings.npy"
_IDS_PATH = _ARTIFACTS_DIR / "ids.json"


def _load_corpus() -> tuple[list[str], list[str]]:
    """Return paper ids and their (title + abstract) documents, in row order."""
    rows = fetch_all(
        """SELECT paper_id, title, abstract, publication_year, cited_by_count
           FROM papers
           WHERE is_stub = 0 AND abstract IS NOT NULL AND abstract <> ''
           ORDER BY paper_id"""
    )
    ids: list[str] = []
    documents: list[str] = []
    for row in rows:
        title = row["title"] or ""
        abstract = row["abstract"] or ""
        ids.append(row["paper_id"])
        documents.append(f"{title} {abstract}".strip())
    return ids, documents


def _build_embeddings(documents: list[str]) -> np.ndarray:
    """TF-IDF over the corpus, reduced to a dense L2-normalized LSA space."""
    vectorizer = TfidfVectorizer(
        stop_words="english",
        max_features=MAX_FEATURES,
        min_df=MIN_DF,
        sublinear_tf=True,
    )
    tfidf = vectorizer.fit_transform(documents)

    # Keep the SVD rank below the available feature count for small corpora.
    n_components = min(SVD_COMPONENTS, tfidf.shape[1] - 1)
    svd = TruncatedSVD(n_components=n_components, random_state=RANDOM_STATE)
    reduced = svd.fit_transform(tfidf)

    embeddings = normalize(reduced, norm="l2").astype(np.float32)
    return embeddings


def _cluster(embeddings: np.ndarray) -> np.ndarray:
    kmeans = KMeans(n_clusters=N_CLUSTERS, random_state=RANDOM_STATE, n_init=10)
    return kmeans.fit_predict(embeddings)


def _layout(embeddings: np.ndarray) -> np.ndarray:
    """Project embeddings to 2D and scale each axis into [-COORD_RANGE, COORD_RANGE]."""
    perplexity = min(30.0, max(5.0, (embeddings.shape[0] - 1) / 3.0))
    tsne = TSNE(
        n_components=2,
        init="pca",
        random_state=RANDOM_STATE,
        perplexity=perplexity,
    )
    coords = tsne.fit_transform(embeddings).astype(np.float64)

    mins = coords.min(axis=0)
    spans = np.where(coords.max(axis=0) - mins == 0, 1.0, coords.max(axis=0) - mins)
    return (coords - mins) / spans * (2 * COORD_RANGE) - COORD_RANGE


def _save_artifacts(ids: list[str], embeddings: np.ndarray) -> None:
    _ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    np.save(_EMBEDDINGS_PATH, embeddings)
    _IDS_PATH.write_text(json.dumps(ids), encoding="utf-8")


def _upsert_map(ids: list[str], coords: np.ndarray, clusters: np.ndarray) -> int:
    """Replace the paper_map rows for the embedded papers in one batch."""
    records = [
        (paper_id, float(coords[i, 0]), float(coords[i, 1]), int(clusters[i]))
        for i, paper_id in enumerate(ids)
    ]
    with get_connection() as conn:
        cur = conn.cursor()
        try:
            cur.executemany(
                """INSERT INTO paper_map (paper_id, x, y, cluster)
                   VALUES (%s, %s, %s, %s)
                   ON DUPLICATE KEY UPDATE x = VALUES(x), y = VALUES(y),
                                           cluster = VALUES(cluster)""",
                records,
            )
            conn.commit()
            return cur.rowcount
        finally:
            cur.close()


def main() -> None:
    ids, documents = _load_corpus()
    if not ids:
        print("No non-stub papers with abstracts found; nothing to build.")
        return

    print(f"Loaded {len(ids)} papers with abstracts.")
    embeddings = _build_embeddings(documents)
    print(f"Built embeddings: {embeddings.shape[0]} x {embeddings.shape[1]} (float32).")

    clusters = _cluster(embeddings)
    coords = _layout(embeddings)

    _save_artifacts(ids, embeddings)
    affected = _upsert_map(ids, coords, clusters)

    print(f"Clusters: {N_CLUSTERS} (KMeans, random_state={RANDOM_STATE}).")
    print(f"Upserted {len(ids)} rows into paper_map (affected={affected}).")
    print(f"Embeddings matrix: {_EMBEDDINGS_PATH}")
    print(f"Row-order ids:     {_IDS_PATH}")


if __name__ == "__main__":
    main()

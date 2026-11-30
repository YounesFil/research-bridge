"""Read queries backing content-based semantic discovery.

Two products of the offline precompute (see ``backend/semantic/build.py``) are
served here:

  * a dense matrix of L2-normalized LSA embeddings, loaded once into a
    module-level cache, over which ``similar_papers`` runs a single cosine
    similarity pass (one NumPy matmul) to find the nearest papers by abstract
    content; and

  * the ``paper_map`` table, read by ``research_map`` as one grouped query to
    return each paper's 2D layout, cluster, and a representative field.

If the embedding artifacts are missing the similarity index loads empty and
``similar_papers`` returns no results, so the module stays importable before the
precompute has been run.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from pydantic import BaseModel

from app.db import fetch_all, fetch_one
from app.models import PaperSummary
from app.repositories.papers import summaries_for_rows

_ARTIFACTS_DIR = Path(__file__).resolve().parent.parent.parent / "semantic" / "artifacts"
_EMBEDDINGS_PATH = _ARTIFACTS_DIR / "embeddings.npy"
_IDS_PATH = _ARTIFACTS_DIR / "ids.json"

_SUMMARY_COLS = "p.paper_id, p.title, p.publication_year, p.cited_by_count, p.is_stub"


# --- response models ------------------------------------------------------

class SimilarItem(PaperSummary):
    similarity: float


class MapNode(BaseModel):
    paper_id: str
    title: str | None = None
    x: float
    y: float
    cluster: int
    field: str | None = None
    cited_by_count: int = 0


# --- similarity index -----------------------------------------------------

class _SimilarityIndex:
    """In-memory view of the precomputed embeddings and their row order."""

    def __init__(self, ids: list[str], embeddings: np.ndarray) -> None:
        self.ids = ids
        self.embeddings = embeddings
        self.row_of = {paper_id: i for i, paper_id in enumerate(ids)}


_index: _SimilarityIndex | None = None


def _get_index() -> _SimilarityIndex:
    """Load the embedding artifacts once; cache an empty index if absent."""
    global _index
    if _index is None:
        if _EMBEDDINGS_PATH.exists() and _IDS_PATH.exists():
            embeddings = np.load(_EMBEDDINGS_PATH).astype(np.float32)
            ids = json.loads(_IDS_PATH.read_text(encoding="utf-8"))
        else:
            embeddings = np.empty((0, 0), dtype=np.float32)
            ids = []
        _index = _SimilarityIndex(ids, embeddings)
    return _index


# --- queries --------------------------------------------------------------

def paper_exists(paper_id: str) -> bool:
    return fetch_one("SELECT 1 AS x FROM papers WHERE paper_id = %s", (paper_id,)) is not None


def _summary_rows(paper_ids: list[str]) -> dict[str, dict]:
    if not paper_ids:
        return {}
    placeholders = ",".join(["%s"] * len(paper_ids))
    rows = fetch_all(
        f"SELECT {_SUMMARY_COLS} FROM papers p WHERE p.paper_id IN ({placeholders})",
        tuple(paper_ids),
    )
    return {r["paper_id"]: r for r in rows}


def similar_papers(paper_id: str, limit: int) -> list[SimilarItem]:
    """Papers whose abstract content is most similar to the given paper.

    Returns an empty list when the paper is not in the embedding index (for
    example a paper without an abstract, or before the precompute has run).
    """
    index = _get_index()
    row = index.row_of.get(paper_id)
    if row is None or index.embeddings.shape[0] == 0:
        return []

    # Embeddings are L2-normalized, so a dot product is the cosine similarity.
    scores = index.embeddings @ index.embeddings[row]
    scores[row] = -np.inf  # never return the query paper itself

    count = min(limit, index.embeddings.shape[0] - 1)
    if count <= 0:
        return []
    top = np.argpartition(-scores, count - 1)[:count]
    top = top[np.argsort(-scores[top])]

    ranked = [(index.ids[i], float(scores[i])) for i in top]
    similarity_of = {pid: round(score, 4) for pid, score in ranked}

    rows_by_id = _summary_rows([pid for pid, _ in ranked])
    ordered = [rows_by_id[pid] for pid, _ in ranked if pid in rows_by_id]
    summaries = summaries_for_rows(ordered)
    return [
        SimilarItem(**summary.model_dump(), similarity=similarity_of[summary.paper_id])
        for summary in summaries
    ]


def research_map(limit: int, field: str | None = None) -> list[MapNode]:
    """Precomputed map nodes, most cited first, with a representative field.

    One grouped query joins ``paper_map`` to ``papers`` and folds each paper's
    topics down to the field of its highest-scoring topic.
    """
    params: list = []
    field_filter = ""
    if field:
        field_filter = (
            "AND EXISTS (SELECT 1 FROM paper_topics ptf JOIN v_topic_hierarchy tf "
            "ON tf.topic_id = ptf.topic_id "
            "WHERE ptf.paper_id = p.paper_id AND tf.field_name = %s)"
        )
        params.append(field)
    params.append(limit)

    rows = fetch_all(
        f"""SELECT pm.paper_id, p.title, pm.x, pm.y, pm.cluster, p.cited_by_count,
                   SUBSTRING_INDEX(
                       GROUP_CONCAT(t.field_name ORDER BY pt.score DESC SEPARATOR '||'),
                       '||', 1) AS field
            FROM paper_map pm
            JOIN papers p ON p.paper_id = pm.paper_id
            LEFT JOIN paper_topics pt ON pt.paper_id = p.paper_id
            LEFT JOIN v_topic_hierarchy t ON t.topic_id = pt.topic_id AND t.field_name IS NOT NULL
            WHERE p.is_stub = 0 {field_filter}
            GROUP BY pm.paper_id, p.title, pm.x, pm.y, pm.cluster, p.cited_by_count
            ORDER BY p.cited_by_count DESC
            LIMIT %s""",
        tuple(params),
    )
    return [
        MapNode(
            paper_id=r["paper_id"],
            title=r["title"],
            x=r["x"],
            y=r["y"],
            cluster=r["cluster"],
            field=r["field"],
            cited_by_count=r["cited_by_count"] or 0,
        )
        for r in rows
    ]

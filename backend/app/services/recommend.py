"""Recommendations and reading paths.

Two related features sit on top of the citation graph:

  * Related-paper recommendations combine four signals - co-citation,
    bibliographic coupling (shared references), topic overlap, and direct
    adjacency - into a single weighted, normalized score. The same scoring runs
    for a single paper or for a whole collection; a collection is treated as a
    multi-paper seed set and the signals are summed across its members.

  * A reading path turns a target paper and its in-dataset references into an
    ordered learning sequence: foundational work first, the target last. The
    ordering is the stored procedure sp_reading_path (recursive CTEs), this file
    only adds the explanation text.
"""
from __future__ import annotations

from pydantic import BaseModel

from app.db import call_proc
from app.models import PaperSummary
from app.repositories import recommend as repo
from app.repositories.papers import summaries_for_rows

# --- response models ------------------------------------------------------

class RelatedReasons(BaseModel):
    co_citation: int = 0
    shared_references: int = 0
    topic_overlap: int = 0
    direct: int = 0


class RelatedItem(PaperSummary):
    score: float
    reasons: RelatedReasons


class PaperRecommendations(BaseModel):
    paper_id: str
    items: list[RelatedItem] = []


class CollectionRecommendations(BaseModel):
    collection_id: int
    items: list[RelatedItem] = []


class ReadingStep(PaperSummary):
    step: int
    role: str
    reason: str


class ReadingPath(BaseModel):
    target: PaperSummary
    steps: list[ReadingStep] = []
    note: str


# --- scoring --------------------------------------------------------------

_W_CO_CITATION = 3
_W_SHARED_REFERENCES = 2
_W_TOPIC_OVERLAP = 1
_W_DIRECT = 2


def _related_items(seeds: list[str], limit: int) -> list[RelatedItem]:
    """Score every candidate drawn from the four signals and return the top `limit`."""
    co = repo.co_citation_counts(seeds)
    shared = repo.shared_reference_counts(seeds)
    topic = repo.topic_overlap_counts(seeds)
    direct = repo.direct_counts(seeds)

    candidates = set(co) | set(shared) | set(topic) | set(direct)
    if not candidates:
        return []

    raw = {
        cid: co.get(cid, 0) * _W_CO_CITATION
        + shared.get(cid, 0) * _W_SHARED_REFERENCES
        + topic.get(cid, 0) * _W_TOPIC_OVERLAP
        + direct.get(cid, 0) * _W_DIRECT
        for cid in candidates
    }
    max_raw = max(raw.values())
    cited = repo.cited_by_counts(list(candidates))

    ranked = sorted(candidates, key=lambda c: (-raw[c], -cited.get(c, 0), c))
    top = ranked[:limit]

    rows = repo.summary_rows(top)
    summaries = summaries_for_rows([rows[c] for c in top if c in rows])

    items: list[RelatedItem] = []
    for summary in summaries:
        cid = summary.paper_id
        items.append(
            RelatedItem(
                **summary.model_dump(),
                score=round(raw[cid] / max_raw, 4) if max_raw else 0.0,
                reasons=RelatedReasons(
                    co_citation=co.get(cid, 0),
                    shared_references=shared.get(cid, 0),
                    topic_overlap=topic.get(cid, 0),
                    direct=direct.get(cid, 0),
                ),
            )
        )
    return items


def recommendations_for_paper(paper_id: str, limit: int) -> list[RelatedItem] | None:
    if not repo.paper_exists(paper_id):
        return None
    return _related_items([paper_id], limit)


def recommendations_for_collection(
    collection_id: int, limit: int
) -> list[RelatedItem] | None:
    if not repo.collection_exists(collection_id):
        return None
    seeds = repo.collection_paper_ids(collection_id)
    if not seeds:
        return []
    return _related_items(seeds, limit)


# --- reading path ---------------------------------------------------------

def _short_title(title: str | None, length: int = 60) -> str:
    if not title:
        return "the target paper"
    title = title.strip()
    return title if len(title) <= length else title[: length - 3].rstrip() + "..."


def reading_path(paper_id: str, max_papers: int) -> ReadingPath | None:
    target_row = repo.paper_summary_row(paper_id)
    if target_row is None:
        return None
    target = summaries_for_rows([target_row])[0]

    # ordering is done in SQL (sp_reading_path, recursive CTEs), here we only
    # attach the paper info and write the "why" text for each step
    rows = call_proc("sp_reading_path", (paper_id, max_papers))
    order = [r["paper_id"] for r in rows]
    by_id = repo.summary_rows(order)
    summaries = {s.paper_id: s for s in summaries_for_rows([by_id[pid] for pid in order])}

    if len(rows) == 1:
        step = ReadingStep(
            **target.model_dump(),
            step=1,
            role="target",
            reason="Target paper; no in-dataset references to sequence.",
        )
        note = (
            f"No imported references, so the path is the paper itself: "
            f"{_short_title(target.title)}."
        )
        return ReadingPath(target=target, steps=[step], note=note)

    steps: list[ReadingStep] = []
    for row in rows:
        pid = row["paper_id"]
        later = row["later_count"]
        if pid == paper_id:
            role, reason = "target", "Target: the paper this reading path leads to."
        elif row["prereq_count"] == 0:
            role = "foundational"
            reason = (
                f"Foundational: cited by {later} later "
                f"paper{'s' if later != 1 else ''} in this path."
                if later
                else "Foundational background for this path."
            )
        else:
            role = "builds-on"
            yr = summaries[pid].publication_year
            reason = f"Builds on earlier work; published {yr}." if yr else "Builds on earlier work in this path."
        steps.append(ReadingStep(**summaries[pid].model_dump(), step=row["step"], role=role, reason=reason))

    note = (
        f"A {len(steps)}-paper reading order from foundational work to "
        f"{_short_title(target.title)}."
    )
    return ReadingPath(target=target, steps=steps, note=note)

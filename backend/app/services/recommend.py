"""Recommendations and reading paths.

Two related features sit on top of the citation graph:

  * Related-paper recommendations combine four signals - co-citation,
    bibliographic coupling (shared references), topic overlap, and direct
    adjacency - into a single weighted, normalized score. The same scoring runs
    for a single paper or for a whole collection; a collection is treated as a
    multi-paper seed set and the signals are summed across its members.

  * A reading path turns a target paper and its in-dataset references into an
    ordered learning sequence: foundational work first, the target last. It is a
    layered topological sort of the citation sub-graph over a bounded candidate
    set, so the order is deterministic and respects "read the cited paper first".
"""
from __future__ import annotations

from pydantic import BaseModel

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

_MAX_REFS = 80  # cap on direct references pulled into the pool (fan-out bound)
_MAX_ENRICH = 80  # cap on one-hop references added behind the top references
_ENRICH_FROM = 5  # top references whose own references enrich the candidate pool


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
    refs = repo.in_dataset_references(paper_id)
    if not refs:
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

    # Candidate pool: the target, its most-cited references, and one hop behind
    # the top few of those. Bounded here to keep the edge query cheap for survey
    # papers; the pool is then capped again by local importance below.
    refs = refs[:_MAX_REFS]
    pool: dict[str, dict] = {paper_id: target_row}
    for row in refs:
        pool.setdefault(row["paper_id"], row)
    hop = sorted(
        repo.references_of([r["paper_id"] for r in refs[:_ENRICH_FROM]]),
        key=lambda r: (-(r.get("cited_by_count") or 0), r["paper_id"]),
    )
    for row in hop:
        if len(pool) >= 1 + _MAX_REFS + _MAX_ENRICH:
            break
        pool.setdefault(row["paper_id"], row)

    pool_ids = list(pool)
    edges = repo.internal_edges(pool_ids)

    cited_by = {pid: pool[pid].get("cited_by_count") or 0 for pid in pool_ids}
    importance = {pid: 0 for pid in pool_ids}
    for _citing, cited in edges:
        importance[cited] += 1

    others = sorted(
        (pid for pid in pool_ids if pid != paper_id),
        key=lambda p: (-importance[p], -cited_by[p], p),
    )
    final = set(others[: max(0, max_papers - 1)]) | {paper_id}

    year = {pid: pool[pid].get("publication_year") for pid in final}
    successors: dict[str, set[str]] = {pid: set() for pid in final}
    indegree = {pid: 0 for pid in final}
    for citing, cited in edges:
        if citing in final and cited in final:
            # Read the cited (older) paper before the citing one.
            if citing not in successors[cited]:
                successors[cited].add(citing)
                indegree[citing] += 1

    def _level_key(pid: str) -> tuple:
        return (year[pid] if year[pid] is not None else 9999, -cited_by[pid], pid)

    # Kahn's algorithm, processed in layers so a topological level is ordered by
    # publication year then citation count.
    order: list[str] = []
    remaining = dict(indegree)
    frontier = [pid for pid in final if remaining[pid] == 0]
    while frontier:
        frontier.sort(key=_level_key)
        order.extend(frontier)
        nxt: list[str] = []
        for pid in frontier:
            for succ in successors[pid]:
                remaining[succ] -= 1
                if remaining[succ] == 0:
                    nxt.append(succ)
        frontier = nxt

    if len(order) < len(final):  # any cycle members, appended deterministically
        placed = set(order)
        order.extend(sorted((pid for pid in final if pid not in placed), key=_level_key))

    if order and order[-1] != paper_id:
        order = [pid for pid in order if pid != paper_id] + [paper_id]

    summaries = {s.paper_id: s for s in summaries_for_rows([pool[pid] for pid in order])}

    steps: list[ReadingStep] = []
    for i, pid in enumerate(order, start=1):
        succ_count = len(successors[pid])
        if pid == paper_id:
            role, reason = "target", "Target: the paper this reading path leads to."
        elif indegree[pid] == 0:
            role = "foundational"
            reason = (
                f"Foundational: cited by {succ_count} later "
                f"paper{'s' if succ_count != 1 else ''} in this path."
                if succ_count
                else "Foundational background for this path."
            )
        else:
            role = "builds-on"
            yr = year[pid]
            reason = f"Builds on earlier work; published {yr}." if yr else "Builds on earlier work in this path."
        steps.append(ReadingStep(**summaries[pid].model_dump(), step=i, role=role, reason=reason))

    note = (
        f"A {len(order)}-paper reading order from foundational work to "
        f"{_short_title(target.title)}."
    )
    return ReadingPath(target=target, steps=steps, note=note)

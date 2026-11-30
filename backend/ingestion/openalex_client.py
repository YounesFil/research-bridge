"""Client for the OpenAlex works API and normalization into our schema shape."""
from __future__ import annotations

import time
from typing import Iterator

import httpx

from app.config import settings

# Fields requested from OpenAlex; keeping this tight makes responses much smaller.
WORK_FIELDS = (
    "id,title,doi,publication_year,cited_by_count,"
    "authorships,topics,referenced_works,abstract_inverted_index"
)

# Fields needed for the enrichment pass (open-access links, venue, per-year
# citation history, and author affiliations). Kept separate from WORK_FIELDS so
# the seed importer's responses stay small.
ENRICH_FIELDS = (
    "id,open_access,primary_location,best_oa_location,counts_by_year,authorships"
)


def short_id(url: str | None) -> str | None:
    """Reduce an OpenAlex (or ORCID) URL to its trailing identifier."""
    if not url:
        return None
    return url.rsplit("/", 1)[-1]


def _clip(value: str | None, max_len: int) -> str | None:
    """Trim a string to fit a column width, or return None for empty input."""
    if not value:
        return None
    value = value.strip()
    if not value:
        return None
    return value[:max_len]


def reconstruct_abstract(inverted_index: dict | None) -> str | None:
    """Rebuild abstract text from OpenAlex's position-keyed inverted index."""
    if not inverted_index:
        return None
    positions: list[tuple[int, str]] = []
    for word, idxs in inverted_index.items():
        for i in idxs:
            positions.append((i, word))
    if not positions:
        return None
    positions.sort(key=lambda pair: pair[0])
    return " ".join(word for _, word in positions)[:60000]


class OpenAlexClient:
    """Minimal synchronous OpenAlex client with retry on rate limiting."""

    def __init__(
        self,
        base_url: str | None = None,
        mailto: str | None = None,
        timeout: float = 30.0,
    ) -> None:
        self.base_url = (base_url or settings.openalex_base_url).rstrip("/")
        self.mailto = mailto if mailto is not None else settings.openalex_mailto
        self._client = httpx.Client(
            base_url=self.base_url,
            timeout=timeout,
            headers={"User-Agent": "ResearchBridge/0.1 (+research project)"},
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "OpenAlexClient":
        return self

    def __exit__(self, *_exc) -> None:
        self.close()

    def _params(self, extra: dict) -> dict:
        params = dict(extra)
        if self.mailto:
            params["mailto"] = self.mailto
        return params

    def _get(self, path: str, params: dict) -> dict:
        last_error: Exception | None = None
        for attempt in range(5):
            try:
                resp = self._client.get(path, params=self._params(params))
            except httpx.TransportError as err:
                # Connection reset, timeout, DNS blip: back off and retry.
                last_error = err
                time.sleep(min(2.0 * (attempt + 1), 10.0))
                continue
            if resp.status_code == 429 or 500 <= resp.status_code < 600:
                # Rate limited or a transient server error: back off and retry.
                last_error = httpx.HTTPStatusError(
                    f"OpenAlex returned {resp.status_code}",
                    request=resp.request,
                    response=resp,
                )
                time.sleep(min(2.0 * (attempt + 1), 10.0))
                continue
            try:
                resp.raise_for_status()
            except httpx.HTTPStatusError as err:
                last_error = err
                break
            return resp.json()
        if last_error is not None:
            raise last_error
        raise RuntimeError("OpenAlex request failed after repeated retries")

    def search_works(
        self, query: str, limit: int = 25, sort: str = "cited_by_count:desc"
    ) -> list[dict]:
        """Return up to `limit` works matching a full-text search query."""
        per_page = min(max(limit, 1), 200)
        data = self._get(
            "/works",
            {"search": query, "per_page": per_page, "sort": sort, "select": WORK_FIELDS},
        )
        return data.get("results", [])[:limit]

    def fetch_works_by_ids(
        self, ids: list[str], batch_size: int = 50, select: str = WORK_FIELDS
    ) -> Iterator[dict]:
        """Yield work records for the given OpenAlex ids, batched by id filter.

        `select` controls which fields OpenAlex returns; pass ENRICH_FIELDS for
        the enrichment pass. Ids that OpenAlex does not know are simply absent
        from the results (the filter endpoint returns 200 with fewer rows rather
        than a 404), so callers should treat missing ids as skipped.
        """
        clean = [i for i in dict.fromkeys(ids) if i]  # de-duplicate, preserve order
        for start in range(0, len(clean), batch_size):
            batch = clean[start : start + batch_size]
            data = self._get(
                "/works",
                {
                    "filter": "openalex_id:" + "|".join(batch),
                    "per_page": len(batch),
                    "select": select,
                },
            )
            yield from data.get("results", [])
            time.sleep(0.1)


def normalize_work(work: dict) -> dict:
    """Flatten an OpenAlex work into {paper, authors, topics, references}."""
    pid = short_id(work.get("id"))

    doi = work.get("doi")
    if doi:
        doi = doi.replace("https://doi.org/", "") or None

    paper = {
        "paper_id": pid,
        "title": work.get("title"),
        "doi": doi,
        "publication_year": work.get("publication_year"),
        "abstract": reconstruct_abstract(work.get("abstract_inverted_index")),
        "cited_by_count": work.get("cited_by_count") or 0,
    }

    authors = []
    for position, authorship in enumerate(work.get("authorships", []), start=1):
        author = authorship.get("author") or {}
        author_id = short_id(author.get("id"))
        if not author_id:
            continue
        authors.append(
            {
                "author_id": author_id,
                "name": author.get("display_name") or "Unknown",
                "orcid": short_id(author.get("orcid")),
                "position": position,
            }
        )

    topics = []
    for topic in work.get("topics", []):
        topic_id = short_id(topic.get("id"))
        sub = topic.get("subfield") or {}
        field = topic.get("field") or {}
        domain = topic.get("domain") or {}
        # topics table needs the whole chain, skip the (rare) incomplete ones
        if not (topic_id and sub.get("id") and field.get("id") and domain.get("id")):
            continue
        topics.append(
            {
                "topic_id": topic_id,
                "name": topic.get("display_name") or "Unknown",
                "subfield_id": int(short_id(sub["id"])),
                "subfield_name": sub.get("display_name") or "Unknown",
                "field_id": int(short_id(field["id"])),
                "field_name": field.get("display_name") or "Unknown",
                "domain_id": int(short_id(domain["id"])),
                "domain_name": domain.get("display_name") or "Unknown",
                "score": topic.get("score"),
            }
        )

    references = [short_id(ref) for ref in work.get("referenced_works", []) if ref]

    return {"paper": paper, "authors": authors, "topics": topics, "references": references}


def parse_enrichment(work: dict) -> dict:
    """Extract the enrichment fields from an OpenAlex work.

    Returns the paper's open-access links, its venue (or None), the per-year
    citation history, and one (author_id, institution) pair per authorship that
    names an institution. Strings are clipped to their column widths.
    """
    pid = short_id(work.get("id"))

    open_access = work.get("open_access") or {}
    oa_url = _clip(open_access.get("oa_url"), 1000)
    is_oa = open_access.get("is_oa")

    primary = work.get("primary_location") or {}
    best_oa = work.get("best_oa_location") or {}
    # Prefer the publisher/primary PDF, then any open-access copy.
    pdf_url = _clip(primary.get("pdf_url") or best_oa.get("pdf_url"), 1000)

    source = primary.get("source") or {}
    venue = None
    if source.get("id") and source.get("display_name"):
        venue = {
            "venue_id": short_id(source["id"]),
            "name": _clip(source["display_name"], 500),
            "venue_type": _clip(source.get("type"), 30),
        }

    counts_by_year: list[dict] = []
    for entry in work.get("counts_by_year") or []:
        year = entry.get("year")
        count = entry.get("cited_by_count")
        if year is None or count is None:
            continue
        counts_by_year.append({"year": int(year), "cited_by_count": int(count)})

    # (author_id, institution) for every authorship that lists an institution.
    # only the first institution is kept if the author lists several.
    author_affiliations: list[tuple[str, dict]] = []
    for authorship in work.get("authorships") or []:
        author_id = short_id((authorship.get("author") or {}).get("id"))
        institutions = authorship.get("institutions") or []
        if not author_id or not institutions:
            continue
        inst = institutions[0] or {}
        if not inst.get("id") or not inst.get("display_name"):
            continue
        author_affiliations.append(
            (
                author_id,
                {
                    "institution_id": short_id(inst["id"]),
                    "name": _clip(inst["display_name"], 500),
                    "country_code": _clip(inst.get("country_code"), 2),
                    "institution_type": _clip(inst.get("type"), 30),
                },
            )
        )

    return {
        "paper_id": pid,
        "oa_url": oa_url,
        "pdf_url": pdf_url,
        "is_oa": is_oa,
        "venue": venue,
        "counts_by_year": counts_by_year,
        "author_affiliations": author_affiliations,
    }

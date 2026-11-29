# API reference

Base URL: `http://localhost:8000`. All responses are JSON. Interactive
documentation (OpenAPI) is available at `/docs`.

A `PaperSummary` is `{paper_id, title, publication_year, cited_by_count, is_stub,
authors[], fields[]}`. List endpoints that paginate return `{total, limit, offset,
items[]}`.

## Meta

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Service descriptor |
| GET | `/health` | Liveness and database connectivity |

## Papers

| Method | Path | Notes |
|--------|------|-------|
| GET | `/papers` | Full-text search over title and abstract. Filters: `q`, `year_from`, `year_to`, `field`, `min_citations`, `limit`, `offset` |
| GET | `/papers/{id}` | Full detail: abstract, authors, topics, reference and local-citation counts |
| GET | `/papers/{id}/references` | Papers this one cites |
| GET | `/papers/{id}/citations` | Papers that cite this one |
| GET | `/papers/{id}/graph` | Ego citation graph (`limit_each`) |
| GET | `/papers/{id}/citation-history` | Citations per year |
| GET | `/papers/{id}/links` | Open-access URL, PDF, venue, DOI |

## Authors

| Method | Path | Notes |
|--------|------|-------|
| GET | `/authors` | Search by name (`q`); ranked by citation impact |
| GET | `/authors/{id}` | Profile: paper count, citation total, h-index, active years, fields, top papers |
| GET | `/authors/{id}/papers` | The author's papers, most cited first |
| GET | `/authors/{id}/collaborators` | Co-authors ranked by papers written together |
| GET | `/authors/{id}/graph` | Co-authorship ego network (nodes weighted by impact, edges by shared papers) |

## Topics and fields

| Method | Path | Notes |
|--------|------|-------|
| GET | `/topics` | Browse/search topics (`q`, `field`) |
| GET | `/topics/{id}` | Topic detail: paper count, yearly trend, overlapping topics, top papers |
| GET | `/topics/{id}/papers` | Papers assigned the topic |
| GET | `/topics/fields/{field_name}` | Field overview: leading topics, top papers, yearly trend |

## Bridge finder

| Method | Path | Notes |
|--------|------|-------|
| GET | `/bridge` | `source`, `target`, `max_edges`. Shortest citation path, shared references, co-citations, and a graph payload |

## Recommendations

| Method | Path | Notes |
|--------|------|-------|
| GET | `/recommend/paper/{id}` | Related papers, each with a blended `score` and a `reasons` breakdown |
| GET | `/recommend/collection/{id}` | Recommendations aggregated across a collection's papers |
| GET | `/recommend/reading-path` | `paper_id`, `max_papers`. An ordered reading sequence from foundational work to the target |

## Discovery and graph intelligence

| Method | Path | Notes |
|--------|------|-------|
| GET | `/discover/similar/{id}` | Papers with the closest abstract (LSA cosine similarity) |
| GET | `/discover/map` | 2D coordinates + cluster for every embedded paper (`limit`, `field`) |
| GET | `/graph/suggested-citations/{id}` | Link-prediction suggestions (Adamic-Adar over the citation graph) |
| GET | `/graph/influential` | Papers ranked by PageRank over the citation graph |

## Collections and notes

| Method | Path | Notes |
|--------|------|-------|
| GET/POST | `/collections` | List or create |
| GET/PUT/DELETE | `/collections/{id}` | Read, rename, delete |
| POST/DELETE | `/collections/{id}/papers/{paper_id}` | Add or remove a paper |
| GET | `/papers/{id}/notes` | Notes for a paper |
| POST | `/notes` | Create a note |
| PUT/DELETE | `/notes/{id}` | Update or delete |

## Insights

| Method | Path | Notes |
|--------|------|-------|
| GET | `/insights/stats` | Dataset totals |
| GET | `/insights/fields` | Papers per field |
| GET | `/insights/trends` | Publications per year |
| GET | `/insights/influential` | Most cited within the dataset |
| GET | `/insights/cross-field` | Papers spanning the most fields |

The aggregate insights endpoints (`fields`, `trends`, `influential`,
`cross-field`) are served from a short-lived in-process cache.

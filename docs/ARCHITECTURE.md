# Architecture

ResearchBridge is a three-tier application: a MySQL database of bibliographic data,
a FastAPI service that reads it, and a React single-page app that renders it. The
central object is the citation graph, and most features are a different question
asked of that graph.

## Data model

The schema (`db/schema.sql`) separates imported bibliographic entities from
application data.

Bibliographic entities, imported from OpenAlex:

- `papers` — one row per work, keyed by the OpenAlex short id. `is_stub` marks a
  paper that is referenced by an imported work but has not itself been imported in
  full; it keeps citation foreign keys valid and is backfilled on a later pass. A
  full-text index on `(title, abstract)` backs search.
- `authors`, `paper_authors` — authorship with position.
- `topics`, `paper_topics` — the OpenAlex topic taxonomy (topic, subfield, field,
  domain) with a per-paper relevance score.
- `citations` — a directed edge with two foreign keys to `papers`
  (`citing_paper_id`, `cited_paper_id`). The primary key indexes forward traversal
  (a paper's references); a secondary index on `cited_paper_id` covers reverse
  traversal (papers that cite it). A check constraint forbids self-citation.

Application data (the user-facing CRUD surface): `users`, `collections`,
`collection_papers`, `notes`.

## Backend

The API is layered so each concern has one place to live:

```
app/routers/      HTTP surface: paths, query validation, status codes
app/services/     multi-step logic (bridge finder, recommendations)
app/repositories/ SQL, one module per domain; returns typed models
app/db.py         connection pool + fetch_all / fetch_one / execute helpers
```

Routers depend on services or repositories; repositories depend only on `db.py`.
All queries are parameterized. Authentication is intentionally a single seam
(`app/deps.py`): every request runs as a seeded demo user, and swapping in real
auth means replacing one dependency.

### Key algorithms

**Bridge finder** (`services/bridge.py`). Given two papers it reports three kinds
of connection: the shortest citation path, found with a bidirectional
breadth-first search that treats the graph as undirected for discovery but redraws
each edge in its true direction; shared references (bibliographic coupling); and
co-citations (papers that cite both). The bidirectional search expands the smaller
frontier each step and stops when the frontiers meet, which keeps it fast on a
graph of this size.

**Recommendations** (`services/recommend.py`). Related papers are scored by
combining four signals drawn from one grouped query each — co-citation,
bibliographic coupling, topic overlap, and direct adjacency — into a weighted sum
(`3, 2, 1, 2`) that is normalized so the strongest result is 1.0. The same scoring
runs for a single paper or a whole collection; a collection is simply a multi-paper
seed set whose signals are summed across members. Each recommendation carries the
counts behind its score so the UI can explain why it was suggested.

**Reading path** (`services/recommend.py`). Given a target paper, the service
collects its in-dataset references (and one hop behind the most important of them),
bounds the candidate set, then builds a prerequisite DAG where an edge from a cited
paper to a citing paper means "read the older one first". A layered topological
sort (Kahn's algorithm) produces the order; within a layer, papers are sorted by
year then citation count. The target is forced last. The result is a deterministic
sequence from foundational work up to the paper the reader asked about.

### Caching

Dataset-wide aggregates (field distribution, yearly trends, most-influential,
cross-field bridges) change only when the data is re-imported, so they are served
from a small in-process TTL cache (`app/cache.py`). Per-user and per-entity reads
are never cached.

## Intelligence layer

Three analytical features sit beside the core API:

- **Semantic discovery** (`backend/semantic/`). TF-IDF over each paper's title and
  abstract is reduced with truncated SVD to 128-dimensional LSA embeddings, stored as
  a numpy artifact. Cosine similarity over those vectors powers "similar by content";
  KMeans clusters and a t-SNE projection (stored in `paper_map`) drive the interactive
  research map.
- **Graph intelligence** (`backend/graphml/`). PageRank over the citation graph
  (stored in `paper_pagerank`) gives an influence ranking that flows through the
  network rather than counting citations directly. Suggested citations use Adamic-Adar
  link prediction over the undirected citation graph: for a paper it scores the
  neighbours-of-neighbours it does not already cite by the connections they share.
- **Enrichment** (`backend/ingestion/enrich.py`). A second OpenAlex pass adds
  open-access and PDF links, venue, per-year citation history
  (`paper_citation_history`), and author affiliations.

The embeddings, clusters, and PageRank are rebuilt by scripts (`python -m
semantic.build`, `python -m graphml.build`) and the enrichment by `python -m
ingestion.enrich`; see the setup guide.

## Frontend

React with Vite, React Router, and TanStack Query, which gives every page caching
and consistent loading, error, and empty states. The design system lives in
`src/index.css` (a dark theme with a teal accent and no external UI framework). The
API client and query hooks are in `src/api/`; shared pieces — the Cytoscape
citation/co-authorship graph, the paper picker, the command palette, charts — are
in `src/components/`.

Routes are code-split with `React.lazy`, so the heaviest dependencies (the
Cytoscape graph renderer and the charting library) load only when a page that uses
them is opened, keeping the initial bundle small.

## Ingestion

The importer (`backend/ingestion/`) runs two passes. The seed pass searches
OpenAlex for the most-cited works per term, imports them with their authors and
topics, and inserts stub rows for everything they reference. The resolve pass
fetches full metadata for those stubs and adds the citation edges among them. Both
passes upsert idempotently, so an import can be re-run or extended without
duplicating data.

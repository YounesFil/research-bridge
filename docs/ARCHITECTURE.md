# Architecture

ResearchBridge is a three-tier application: a MySQL database of bibliographic data,
a FastAPI service that reads it, and a React single-page app that renders it. The
central object is the citation graph, and most features are a different question
asked of that graph.

## Data model

The schema (`db/schema.sql`, 19 tables, all in 3NF) separates imported bibliographic
entities from application data. Ids are the OpenAlex ids, so a re-import never makes
duplicates. See `docs/REPORT_DRAFT.md` for the ER diagram.

Bibliographic entities, imported from OpenAlex:

- `papers` - one row per work. `is_stub` marks a paper that is referenced by an
  imported work but has not been imported in full; it keeps citation foreign keys
  valid and is backfilled on a later pass. A full-text index on `(title, abstract)`
  backs search. `venue_id` points to `venues` (journal / conference / repository).
- `authors`, `paper_authors` - authorship with position. The author's institution is
  stored on `paper_authors.institution_id` (-> `institutions`), because an author can
  change institution between papers.
- `domains` -> `fields` -> `subfields` -> `topics`, plus `paper_topics` - the OpenAlex
  topic taxonomy split into one table per level (the old flat `topics` table had a
  transitive dependency topic -> subfield -> field -> domain), with a per-paper
  relevance score. `v_topic_hierarchy` joins it back together for reads.
- `citations` - a directed edge with two foreign keys to `papers`
  (`citing_paper_id`, `cited_paper_id`). The primary key indexes forward traversal
  (a paper's references); a secondary index on `cited_paper_id` covers reverse
  traversal (papers that cite it). A check constraint forbids self-citation.
- `paper_citation_history`, `paper_pagerank`, `paper_map` - per-year citation counts,
  PageRank scores and the 2D research map.

Application data (the user-facing CRUD surface): `users`, `collections`,
`collection_papers`, `notes`, and `activity_log` (written only by triggers).

Stored programs (`db/routines.sql`): 5 views, 3 functions, 5 procedures, 7 triggers
and 2 events. The ones the app calls directly are `sp_shortest_citation_path`
(Bridge Finder), `sp_reading_path`, `sp_copy_collection`, `sp_upsert_topic` (importer)
and `sp_compute_pagerank` (`graphml.build` and a weekly event).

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

**Bridge finder** (`services/bridge.py` + `sp_shortest_citation_path`). Given two
papers it reports three kinds of connection: the shortest citation path, shared
references (bibliographic coupling), and co-citations (papers that cite both). The
path is a breadth-first search inside MySQL: a temporary table holds every paper
reached so far with its parent and depth, each loop adds the neighbours of the
current frontier in both citation directions (`INSERT IGNORE` keeps the first,
shortest, way a paper was reached), and a recursive CTE walks the parent pointers
back from the target to rebuild the path.

**Recommendations** (`services/recommend.py`). Related papers are scored by
combining four signals drawn from one grouped query each — co-citation,
bibliographic coupling, topic overlap, and direct adjacency — into a weighted sum
(`3, 2, 1, 2`) that is normalized so the strongest result is 1.0. The same scoring
runs for a single paper or a whole collection; a collection is simply a multi-paper
seed set whose signals are summed across members. Each recommendation carries the
counts behind its score so the UI can explain why it was suggested.

**Reading path** (`sp_reading_path`). Given a target paper, a recursive CTE collects
what it cites and what those cite (two levels). The papers most cited inside that
pool are kept, then a second recursive CTE gives every kept paper a layer = the
longest chain of citations leading to it inside the set (layer 0 cites nothing else
in the set, so it is read first). Papers are ordered by layer, then year, then
citation count, and the target is always last. `services/recommend.py` only adds
the explanation text for each step.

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
- **Graph intelligence**. PageRank over the citation graph is the stored procedure
  `sp_compute_pagerank` (power iteration, 50 rounds, damping 0.85); scores go in
  `paper_pagerank` and the view `v_paper_influence` ranks them. It gives an influence
  ranking that flows through the network rather than counting citations directly. Suggested citations use Adamic-Adar
  link prediction over the undirected citation graph: for a paper it scores the
  neighbours-of-neighbours it does not already cite by the connections they share.
- **Enrichment** (`backend/ingestion/enrich.py`). A second OpenAlex pass adds
  open-access and PDF links, the venue (`venues`), per-year citation history
  (`paper_citation_history`), and the institution of each authorship (`institutions`).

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

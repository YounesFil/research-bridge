# ResearchBridge: Exploring How Research Connects Through Citations

**Team:** TODO names · **Course:** TODO · **Date:** TODO

> Draft for the final report. Copy each section into project_template.docx.
> Anything marked TODO needs a team member to fill it in.

---

## 1. Introduction

### Goal
ResearchBridge is a web app for exploring scientific papers through their citations.
You can search papers, look at who cites what, find how two papers from different
areas are connected, get a reading order for a hard paper, and save papers into
collections with your own notes.

### Motivation
When you start reading about a new topic it is hard to know which papers matter and
in what order to read them. Google Scholar shows citation counts, but it does not
show *how* papers relate to each other. For example, a student who knows computer
vision might want to know how a 1962 neuroscience paper about neurons in the cat's
visual cortex ended up influencing modern language models. That question is about
paths in a citation graph, and a relational database with the right tables and
recursive queries can answer it.

### Why a database
The data is naturally relational: papers have many authors, authors have many papers,
papers have many topics, and the citation table is a many-to-many relationship of
papers with themselves. Almost every feature is a join, an aggregate, or a recursive
query over these tables. Keeping the graph in MySQL also means the user data
(collections, notes) can reference the papers with real foreign keys, and features
like PageRank and shortest paths can run where the data already is.

### Main features
- Search papers (full-text index on title and abstract), filter by field and year
- Paper page with references, citing papers, topics, venue, open-access link and a
  per-year citation chart
- **Bridge Finder**: shortest citation path between two papers, plus shared
  references and co-citations
- **Reading path**: ordered list of what to read before a paper
- Related-paper recommendations, PageRank "influential papers", research map
- Authors, topics and fields pages with trends
- Collections and notes (create, view, rename, duplicate, delete) and a recent
  activity feed that is written by triggers

---

## 2. Database design

### ER diagram

TODO: insert the MySQL Workbench diagram here (`docs/images/erd.png`).
How we made it: Workbench → Database → Reverse Engineer → connect to
`research_bridge` → select all tables → Execute. Then Arrange → Autolayout and
File → Export → Export as PNG.

The same model as a text diagram (renders on GitHub):

```mermaid
erDiagram
    domains      ||--o{ fields                 : contains
    fields       ||--o{ subfields              : contains
    subfields    ||--o{ topics                 : contains
    topics       ||--o{ paper_topics           : "tagged in"
    papers       ||--o{ paper_topics           : has
    venues       |o--o{ papers                 : publishes
    papers       ||--o{ paper_authors          : "written by"
    authors      ||--o{ paper_authors          : writes
    institutions |o--o{ paper_authors          : "affiliation of"
    papers       ||--o{ citations              : "citing paper"
    papers       ||--o{ citations              : "cited paper"
    papers       ||--o{ paper_citation_history : "yearly counts"
    papers       ||--o| paper_pagerank         : score
    papers       ||--o| paper_map              : position
    users        ||--o{ collections            : owns
    collections  ||--o{ collection_papers      : contains
    papers       ||--o{ collection_papers      : "saved in"
    users        ||--o{ notes                  : writes
    papers       ||--o{ notes                  : "about"
    users        ||--o{ activity_log           : did

    papers {
        varchar paper_id PK
        text title
        smallint publication_year
        int cited_by_count
        varchar venue_id FK
        boolean is_oa
        boolean is_stub
    }
    citations {
        varchar citing_paper_id PK,FK
        varchar cited_paper_id PK,FK
    }
    paper_authors {
        varchar paper_id PK,FK
        varchar author_id PK,FK
        smallint author_position
        varchar institution_id FK
    }
    topics {
        varchar topic_id PK
        varchar name
        smallint subfield_id FK
    }
    collections {
        int collection_id PK
        int user_id FK
        varchar name
    }
```

### Tables (19)

| Group | Tables |
|-------|--------|
| Topic taxonomy | `domains`, `fields`, `subfields`, `topics` |
| Bibliographic data | `papers`, `venues`, `authors`, `institutions`, `paper_authors`, `paper_topics`, `citations`, `paper_citation_history` |
| Computed results | `paper_pagerank`, `paper_map` |
| User data | `users`, `collections`, `collection_papers`, `notes`, `activity_log` |

### Key relationships
- **citations** is a self-referencing many-to-many on `papers`. It has two foreign
  keys to the same table: `citing_paper_id` and `cited_paper_id`. The composite
  primary key `(citing, cited)` is the index for "what does this paper cite", and a
  second index on `cited_paper_id` is for "who cites this paper". A CHECK stops a
  paper from citing itself.
- **paper_authors** links papers and authors (M:N) and also stores the institution
  for that authorship. We put `institution_id` here and not on `authors` because the
  same author can be at different places on different papers, so the affiliation
  depends on the pair (paper, author), not on the author alone.
- **Topic taxonomy**: OpenAlex classifies every topic into subfield → field → domain.
  Each level is its own table with a foreign key to its parent.
- **venues**: each paper has at most one venue (journal, conference or repository
  like arXiv). `ON DELETE SET NULL` keeps the paper if a venue is removed.
- **User data**: a user owns collections and notes; `collection_papers` is the M:N
  between collections and papers. Deleting a user or collection cascades.
- **Stub papers**: when an imported paper cites something we have not imported yet,
  we insert a row with `is_stub = 1` so the citation foreign key still works. The
  resolve pass of the importer fills most stubs in (159 of 5,490 papers are still
  stubs).

### Normalization (3NF)
Our first version had two problems we fixed:

1. `topics(topic_id, name, subfield_name, field_name, domain_name)` had a
   transitive dependency: topic_id → subfield_name → field_name → domain_name. A
   field name was repeated for every topic in that field (26 fields, 1,193 topics).
   We split it into `domains`, `fields`, `subfields`, `topics`.
2. `papers.venue` and `authors.affiliation` were free-text columns. The same venue
   name was stored on hundreds of papers, and an author could only have one
   affiliation. Now they are `venues` and `institutions` tables (keyed by the
   OpenAlex source and institution ids) with foreign keys.

We also removed `paper_pagerank.rank_position`. The rank depends on the scores of all
the other papers, not on the row's key, so storing it is redundant and goes stale.
The view `v_paper_influence` computes it with `ROW_NUMBER()` instead.

After this every non-key column depends only on the whole key of its table
(for the junction tables, both parts of the composite key).

### Constraints
- 19 primary keys, 20 foreign keys (with `CASCADE` / `SET NULL` chosen per relation)
- 13 CHECK constraints, for example: year between 1000 and 2100, citation counts
  ≥ 0, topic score between 0 and 1, author position ≥ 1, no self-citation,
  non-blank collection names and notes, allowed values for `activity_log.action`
- UNIQUE: domain name, field name, username, and (user_id, collection name) so one
  user cannot have two collections with the same name

### Stored programs (`db/routines.sql`)

| Kind | Name | What it does | Used by |
|------|------|--------------|---------|
| View | `v_topic_hierarchy` | topic + subfield/field/domain names joined back | all topic/field API reads |
| View | `v_paper_main_field` | field of each paper's highest scoring topic | report queries |
| View | `v_paper_influence` | PageRank score + rank with `ROW_NUMBER()` | Influential page |
| View | `v_author_stats` | papers, citations, active years per author | Q3 |
| View | `v_field_stats` | papers, average citations, % open access per field | Q1 |
| Function | `fn_author_h_index` | h-index of an author | Q3, tests |
| Function | `fn_coupling_strength` | number of shared references of two papers | Q12 |
| Function | `fn_paper_main_field` | main field of one paper | Q11 |
| Procedure | `sp_shortest_citation_path` | BFS with temp tables + recursive CTE | Bridge Finder |
| Procedure | `sp_reading_path` | two recursive CTEs, layered ordering | Reading path |
| Procedure | `sp_compute_pagerank` | PageRank by power iteration | `graphml.build`, event |
| Procedure | `sp_copy_collection` | copies a collection in one transaction | "Duplicate" button |
| Procedure | `sp_upsert_topic` | inserts a topic and its whole hierarchy | importer |
| Trigger | `trg_collections_bi/bu` | trims collection names before the CHECK | collections |
| Trigger | `trg_cp_ai/ad`, `trg_notes_ai/au/ad` | write to `activity_log` | activity feed |
| Event | `ev_refresh_pagerank` | weekly PageRank recompute | |
| Event | `ev_trim_activity_log` | daily, deletes log rows older than 90 days | |

Transactions: `sp_copy_collection` and `sp_compute_pagerank` use
`START TRANSACTION ... COMMIT` with an exit handler that does `ROLLBACK` and
re-raises the error. The importer also commits once per paper and rolls back if any
insert for that paper fails.

---

## 3. Data sources and methods

### Source
All data comes from the **OpenAlex API** (https://api.openalex.org) [1], an open
catalog of scholarly works. It is a primary source: we call the API ourselves, we do
not use any pre-made dataset. No API key is needed.

### How we acquired it
1. **Seed pass.** For each of 6 search terms (`deep learning`, `reinforcement
   learning`, `large language models`, `computational neuroscience`, `robot
   navigation`, `computer vision`) we request the 20 most cited works
   (`/works?search=...&sort=cited_by_count:desc`). Each work is inserted with its
   authors, topics and its reference list. Every referenced work we do not have yet
   is inserted as a stub.
2. **Resolve pass.** We fetch the stubs in batches of 50 ids (`filter=openalex:W1|W2|...`)
   and import them fully, but this time references to unknown papers are skipped,
   so the graph gets denser without growing forever.
3. **Enrichment pass.** For every full paper we fetch the venue, open access links,
   `counts_by_year` and the institution of each authorship.
4. **Derived data.** `CALL sp_compute_pagerank(50)` and the semantic map script
   (TF-IDF + SVD + KMeans + t-SNE on titles/abstracts).

### Cleaning
- OpenAlex gives abstracts as an *inverted index* (word → positions); we rebuild
  the text by sorting the words by position.
- OpenAlex URLs are cut down to the short id (`https://openalex.org/W123` → `W123`).
  Because we use these ids as primary keys, every insert is an upsert and re-running
  the import never makes duplicates.
- Self-citations in the reference list are dropped (also enforced by a CHECK).
- Topics that are missing a subfield, field or domain are skipped, since the
  hierarchy tables need all levels.
- Strings are trimmed and clipped to the column size; empty strings become NULL.
- When the same paper is fetched twice, `cited_by_count` keeps the larger value and a
  full row is never turned back into a stub (`LEAST(is_stub, ...)`).

### Reproduce
```bash
mysql -u root -p < db/bootstrap.sql
mysql -u root -p research_bridge < db/schema.sql
mysql -u root -p research_bridge < db/routines.sql
mysql -u root -p research_bridge < db/seed.sql
cd backend
python -m ingestion.run_import --per-term 20     # ~3 min
python -m ingestion.enrich                       # ~2 min
python -m graphml.build
python -m semantic.build
mysql -u root -p research_bridge < ../db/demo_data.sql
```

### Size of the data (after import on 2026-11-29)

| Table | Rows | | Table | Rows |
|-------|-----:|-|-------|-----:|
| paper_citation_history | 64,031 | | institutions | 1,873 |
| citations | 46,352 | | venues | 1,199 |
| paper_authors | 27,156 | | topics | 1,193 |
| authors | 16,985 | | subfields | 192 |
| paper_topics | 15,984 | | fields | 26 |
| papers | 5,490 (5,331 full) | | domains | 4 |
| paper_pagerank | 5,331 | | users / collections / notes | 3 / 4 / 7 (demo data) |
| paper_map | 4,126 | | | |

Papers range from 1687 to 2026.

---

## 4. Use cases

All 20 queries are in `db/queries.sql`, and the full output of one run is in
`docs/query_results.txt`. The whole file runs in about 15 seconds.

| # | Question | SQL used | What we found |
|---|----------|----------|---------------|
| Q1 | Top 3 papers in every field | `RANK() OVER (PARTITION BY field)`, view | ResNet (2016) leads CS with 291k citations |
| Q2 | Which fields borrow most from other fields | double join to a view, window `SUM() OVER` | 94% of Engineering's cross-field references go to CS; CS cites Neuroscience more than any other field |
| Q3 | Highest h-index authors | stored function, view | Bengio 94, LeCun 68, Hinton 64 (inside our data) |
| Q4 | Papers and citations by country | `DISTINCT` subquery, aggregates | US 2,765 papers, then GB, CA, DE, CN |
| Q5 | Is research getting more international | CTE, conditional `AVG` | 3% of papers in the 1970s had authors from 2+ countries, 30% in the 2010s |
| Q6 | Most cited institutions (≥5 papers) | `GROUP BY ... HAVING` | |
| Q7 | Best venues by average citations | join + `HAVING` | Nature Methods, Genome Biology, Psychological Review |
| Q8 | Open access before vs after 2010 per field | `CASE` inside `AVG` | CS went from 35% to 77% OA |
| Q9 | Papers gaining attention fastest | citation history, `@variables` | YOLOv7, RAG, PaLM |
| Q10 | How old are the papers each field cites | 3-way join on citations | Decision Sciences cites the oldest work (12.3 years), Engineering the newest (4.7) |
| Q11 | Papers underrated by citation count | `ROW_NUMBER` vs `RANK`, function | "On associative memory" (1980) is #6 by PageRank but #2724 by citations |
| Q12 | Most similar pairs by shared references | self join on citations, function check | LLM survey and Llama 3 share 91 references |
| Q13 | Most often co-cited pairs | self join on citations | COCO + ResNet cited together 124 times |
| Q14 | Most frequent co-author pairs | self join on paper_authors, `IN` subquery | Bengio & Courville, 19 joint papers |
| Q15 | Topics that grew most | conditional `SUM` | Topic Modeling, NLP, Few-shot learning |
| Q16 | GPT-3's citation lineage, 3 levels back | `WITH RECURSIVE` | reaches back to the 1910s within 3 hops |
| Q17 | How does Hubel & Wiesel (1962) connect to GPT-3 | `CALL sp_shortest_citation_path` | 3 hops, through Swin Transformer |
| Q18 | Reading order for ResNet | `CALL sp_reading_path` | LeNet 1989 → ImageNet → … → ResNet |
| Q19 | What each collection should read next | CTE, `ROW_NUMBER`, `NOT IN` | Llama 2 cites 7 papers of the LLM list |
| Q20 | User activity summary | correlated subqueries, trigger-filled log | |

TODO: for the final report, paste the SQL and output for at least 5 of these
(suggest Q2, Q5, Q16, Q17, Q18) and add charts:
- Q5 as a line chart (% international by decade)
- Q8 as a grouped bar chart (before/after 2010 per field)
- Q2 as a heat map or chord diagram (citing field × cited field)

Example, Q17 output:

```
step  title                                                                   year
0     Receptive fields, binocular interaction and functional architecture...  1962
1     Swin Transformer: Hierarchical Vision Transformer using Shifted Windows 2021
2     Efficient Transformers: A Survey                                        2022
3     Language Models are Few-Shot Learners                                   2020
```

### How the graph procedures work
**Shortest path.** A breadth-first search in a stored procedure. `bfs_seen(paper_id
PK, parent_id, depth)` starts with the source. Each loop inserts all papers the
frontier cites and all papers that cite the frontier with `INSERT IGNORE`; because
`paper_id` is the primary key, only the first (shortest) way of reaching a paper is
kept. The loop stops when the target is reached, nothing new was added, or the hop
limit is hit. Then a `WITH RECURSIVE` CTE follows `parent_id` from the target back to
the source. One MySQL limitation we ran into: a query can't open the same
temporary table twice, so the frontier is kept in a second temp table, and the
recursive CTE's first row comes from variables.

**Reading path.** A recursive CTE collects references up to 2 levels back. We keep
the papers that are cited the most *inside* that pool, then a second recursive CTE
computes each paper's layer (longest chain of citations before it). Sorting by layer
gives an order where a paper always comes after the papers it cites. At first this
took 3 seconds for a survey with 832 references, because the optimizer guessed the
CTE had 6 rows and cross-joined it with itself (1.9 million rows, seen with
`EXPLAIN ANALYZE`). Forcing the join order with `STRAIGHT_JOIN` brought it to 30 ms.

**PageRank.** Power iteration with two temp tables. We checked our result against
the networkx library: the difference is under 2·10⁻⁷ and the top 20 are identical.

---

## 5. Application interface

TODO: replace with fresh screenshots from the final build. Existing ones are in
`docs/images/`.

- **Figure 1. Dashboard** (`dashboard.jpg`): dataset numbers, papers per field and per year.
- **Figure 2. Bridge Finder** (TODO screenshot): pick two papers, the path is drawn
  as a graph, shared references and co-citations listed below.
- **Figure 3. Reading path** (`reading-path.jpg`): numbered steps with the reason
  each paper is there.
- **Figure 4. Citation neighborhood** (`citation-graph.jpg`): references and citing
  papers of one paper.
- **Figure 5. Research map** (`research-map.jpg`): papers placed by content similarity.
- **Figure 6. Co-authorship network** (`author-network.jpg`).
- **Figure 7. Collections** (TODO screenshot): create / rename / duplicate / delete,
  and the recent activity list from the triggers.
- **Figure 8. Error handling** (TODO screenshot): creating a collection with a name
  that already exists shows "That already exists" (HTTP 409 from the UNIQUE key).

How the app talks to the database: React calls the FastAPI backend, which runs
parameterized SQL through mysql-connector-python (`backend/app/db.py`).
Procedures are called with `cursor.callproc` (`call_proc` helper). MySQL errors
are turned into HTTP errors in one place (`backend/app/main.py`): duplicate key →
409, CHECK violation → 422, missing foreign key → 404, `SIGNAL` from a procedure →
400.

---

## 6. Conclusions

### What we accomplished
- A 19-table schema in 3NF with 20 foreign keys and 13 CHECK constraints, filled with
  about 190,000 rows of real data from OpenAlex
- The graph algorithms (shortest path, reading order, PageRank) run inside MySQL as
  stored procedures with recursive CTEs
- 20 analysis queries, and a web app where users can search, view, add, update and
  delete their own data

### Findings
- Research is a lot more international than it used to be (3% → 30% of papers with
  authors from more than one country, 1970s → 2010s).
- Computer science is the "hub" of our dataset: most other fields cite it more than
  anything else, while CS itself mostly borrows from neuroscience and math.
- Raw citation counts miss some important papers. Old neural network papers like
  "On associative memory" have few citations but very high PageRank, because the
  papers that do cite them are themselves very influential.
- Only 3 hops separate a 1962 paper on cat visual neurons from GPT-3.

### Limitations
- The dataset starts from the top cited papers for 6 search terms, so it is biased
  toward famous, older, CS-heavy work. Results are about our dataset, not all of
  science.
- `counts_by_year` from OpenAlex only goes back to 2012.
- OpenAlex sometimes has two records for the same paper (preprint and published
  version), e.g. the RAG paper appears twice in Q9.
- There is no login; everything runs as the seeded `demo` user.
- The reading path is a heuristic (it only looks 2 levels back) and the shortest
  path ignores citation direction while searching.

---

## 7. Author contributions

TODO: fill in honestly, every member should appear.

| Member | Contributions |
|--------|---------------|
| TODO | |
| TODO | |
| TODO | |

---

## 8. References

[1] J. Priem, H. Piwowar, and R. Orr, "OpenAlex: A fully-open index of scholarly
works, authors, venues, institutions, and concepts," arXiv:2205.01833, 2022.

[2] S. Brin and L. Page, "The anatomy of a large-scale hypertextual Web search
engine," *Computer Networks and ISDN Systems*, vol. 30, no. 1–7, pp. 107–117, 1998.

[3] M. M. Kessler, "Bibliographic coupling between scientific papers," *American
Documentation*, vol. 14, no. 1, pp. 10–25, 1963.

[4] H. Small, "Co-citation in the scientific literature: A new measure of the
relationship between two documents," *Journal of the American Society for
Information Science*, vol. 24, no. 4, pp. 265–269, 1973.

[5] J. E. Hirsch, "An index to quantify an individual's scientific research output,"
*PNAS*, vol. 102, no. 46, pp. 16569–16572, 2005.

[6] L. A. Adamic and E. Adar, "Friends and neighbors on the Web," *Social Networks*,
vol. 25, no. 3, pp. 211–230, 2003.

[7] E. F. Codd, "Further normalization of the data base relational model," in *Data
Base Systems*, R. Rustin, Ed. Prentice-Hall, 1972, pp. 33–64.

[8] Oracle, *MySQL 8.4 Reference Manual*, sections on WITH (common table
expressions), stored programs, and window functions.
https://dev.mysql.com/doc/refman/8.4/en/

---

## Appendix: plan for the video (≤ 10 min, everyone talks)

| Time | Who | What |
|------|-----|------|
| 0:00–1:00 | TODO | problem and motivation (the "how does 1962 connect to GPT-3" question) |
| 1:00–3:00 | TODO | ER diagram in Workbench, 3NF changes, constraints |
| 3:00–6:00 | TODO | app demo: search → paper page → Bridge Finder → reading path → collections (add, rename, duplicate, duplicate name error, notes, activity feed) |
| 6:00–8:30 | TODO | Workbench: `CALL sp_shortest_citation_path`, `CALL sp_reading_path`, 2–3 queries from queries.sql, show `activity_log` filling up after using the app |
| 8:30–10:00 | TODO | findings and limitations |

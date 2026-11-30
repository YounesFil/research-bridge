# Setup

ResearchBridge runs entirely on a developer's machine: a local MySQL database, a
Python API, and a Vite dev server. Each contributor keeps their own copy of the
database, built from the same schema and loaded from the same source, so everyone
gets identical results.

## Prerequisites

- MySQL 8
- Python 3.12
- Node.js 18+ and npm

## 1. Database

Create the database and the application user (run once, as a MySQL administrator):

```bash
mysql -u root -p < db/bootstrap.sql
```

Load the schema, the stored programs and the seed row (also as root, because
creating functions and triggers needs SUPER when binary logging is on):

```bash
mysql -u root -p research_bridge < db/schema.sql
mysql -u root -p research_bridge < db/routines.sql
mysql -u root -p research_bridge < db/seed.sql
```

`db/bootstrap.sql` creates the `research_bridge` database and an `rb_app` user with
a local development password. Change that password for your own machine and put the
real value in `backend/.env` (below); it is never committed.

The `db/` folder:

| file | what it is |
|------|------------|
| `bootstrap.sql` | database + `rb_app` user (run once) |
| `schema.sql` | all 19 tables, keys and CHECK constraints (3NF). Re-running it drops everything |
| `routines.sql` | views, functions, stored procedures, triggers and events |
| `seed.sql` | the default `demo` user |
| `demo_data.sql` | example collections/notes for a few users (run after the import) |
| `queries.sql` | the 20 use-case queries from the report (`docs/query_results.txt` is their output) |

The event scheduler has to be on for the two events in `routines.sql` (it is on by
default in MySQL 8; check with `SHOW VARIABLES LIKE 'event_scheduler';`).

**Upgrading an older copy of the database:** the schema changed (topics, venues and
institutions were normalized), so drop and rebuild: run `schema.sql`, `routines.sql`,
`seed.sql` again and re-import. The whole import takes about 5 minutes.

## 2. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate              # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env               # macOS/Linux: cp .env.example .env
```

Edit `backend/.env` and set `DB_PASSWORD` to the password you chose for `rb_app`.

Run the API:

```bash
python -m uvicorn app.main:app --port 8000
```

Interactive documentation is served at <http://localhost:8000/docs>.

## 3. Data

Populate the database from OpenAlex (no API key required). From `backend/`:

```bash
python -m ingestion.run_import --per-term 25
```

The importer runs two passes: a seed pass that imports the most-cited works for a
set of search terms along with stub rows for everything they reference, and a
resolve pass that backfills metadata for those stubs and densifies the citation
edges. Both passes use idempotent upserts, so the command is safe to re-run. Pass
`--terms "graph neural networks" "slam"` to choose your own topics, or `--mailto
you@example.com` to use OpenAlex's faster polite pool.

To share an identical dataset across a team, export a dump once and load it on the
other machines rather than each person re-importing:

```bash
mysqldump -u rb_app -p research_bridge > research_bridge_dump.sql
mysql -u rb_app -p research_bridge < research_bridge_dump.sql
```

## 3b. Intelligence layer

After the core data is imported, build the derived data. From `backend/`:

```bash
python -m ingestion.enrich      # venues, open-access links, citation history, institutions
python -m graphml.build         # PageRank (just calls the sp_compute_pagerank procedure)
python -m semantic.build        # abstract embeddings, clusters, and the research map
```

`enrich` calls the OpenAlex API, so it needs a network connection; the other two run
locally. PageRank is also refreshed once a week by the `ev_refresh_pagerank` event.

Optionally load the example user data and run the report queries:

```bash
mysql -u root -p research_bridge < db/demo_data.sql
mysql -u root -p research_bridge --table < db/queries.sql
```

## 4. Frontend

```bash
cd frontend
npm install
npm run dev
```

The app runs at <http://localhost:5173> and reads its API base URL from
`frontend/.env` (`VITE_API_BASE_URL`, default `http://127.0.0.1:8000`). The backend
must be running for the app to load data.

## Tests

From `backend/`, with the database running:

```bash
.venv\Scripts\python.exe -m pytest
```

The suite exercises the API end to end against the local database and cleans up any
rows it creates.

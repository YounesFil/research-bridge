# ResearchBridge

ResearchBridge turns a relational database of scientific papers and their citations into an interactive map of how ideas travel across disciplines. It imports real scholarly metadata from the [OpenAlex](https://openalex.org) API into a **19-table 3NF MySQL 8 database**—running core graph algorithms (shortest citation paths, topological reading orders, and iterative PageRank) directly inside MySQL stored procedures and recursive CTEs—and serves it through a **FastAPI** backend and an **Ink & Paper** **React** frontend.

![ResearchBridge — Papers explorer and interactive year landscape](docs/images/papers-home.jpg)

---

## Interactive walkthrough

### 1. Explore papers & brush the year landscape
Hover fields in the margin to light up their mountain ridges, drag across the ink-wash landscape to filter by year range, search titles and abstracts in real time (`/`), and open any paper with an ink-wash page transition.

![Interactive exploration: year landscape brushing, search, and paper detail](docs/images/demo-explore.gif)

### 2. Bridge Finder & topological Reading Path
Trace the shortest chain of citations between any two papers (e.g., Hubel & Wiesel's 1962 visual-cortex study to GPT-3 in 3 hops), inspect the drawn citation subgraph, and generate a prerequisite reading order from foundational works up to a target paper.

![Bridge Finder shortest path, drawn citation graph, and ResNet reading path](docs/images/demo-bridge.gif)

### 3. Semantic Research Map
Every paper with an abstract is projected into 2D space via TF-IDF, 128-D truncated SVD (LSA), KMeans (12 clusters encoded with 4 WCAG-validated hues × 3 shapes), and t-SNE. Hover any point to preview the paper or filter by discipline.

![Semantic Research Map with hover previews and field filtering](docs/images/demo-map.gif)

---

## What it does

- **Papers explorer & year landscape (`/`)** — full-text search across titles and abstracts (`/` shortcut), an interactive mountain-range year brush, field index filtering, citation threshold controls, and URL-synced filter state.
- **Paper pages (`/paper/:id`)** — full abstract, authors, venue, open-access/PDF and external lookups (Google Scholar, Semantic Scholar, OpenAlex), per-year citation sparkline, live citation-neighborhood graph, **related papers** (co-citation + bibliographic coupling + topic overlap), **similar by content** (LSA cosine similarity), **suggested citations** (Adamic-Adar link prediction), and personal **notes**.
- **Bridge Finder (`/bridge`)** — pick any two papers to compute the shortest undirected citation path (`sp_shortest_citation_path`), inspect the drawn Cytoscape network, and review shared references and co-citing papers.
- **Reading Path (`/reading-path`)** — turn any target paper into a layered, topologically ordered reading list (`sp_reading_path`) running from foundational prerequisites up to the paper itself.
- **Graph Explorer (`/graph`)** — start from any paper and walk outward interactively, clicking nodes in the Cytoscape network to pull in references and citing works.
- **Research Map (`/map`)** — 2D semantic landscape of 4,100+ papers grouped into 12 unsupervised abstract clusters, filterable by field.
- **Trends (`/trends`)** — dataset-wide numbers behind the landscape: papers by field, yearly publication bar chart, most-cited works in the library, and cross-field bridge papers.
- **Authors (`/authors`, `/author/:id`)** — researcher profiles with citation impact, `h`-index (`fn_author_h_index`), an ink-dot publication timeline, and collaborator networks.
- **Topics & Fields (`/topics`, `/topic/:id`, `/field/:name`)** — navigate the 4-level OpenAlex taxonomy (`domains → fields → subfields → topics`) with overlap and trend views.
- **Collections, Notes & Activity Feed (`/collections`)** — create, rename, atomically duplicate (`sp_copy_collection`), and delete reading lists, get `"Read next"` collection recommendations, and view a database-trigger-populated `activity_log` feed.
- **Command Palette (`Cmd/Ctrl+K`)** — jump directly to any paper, author, or topic from anywhere in the app.

---

## Screenshots

| Bridge Finder (`Hubel & Wiesel 1962 → GPT-3`) | Reading Path (`ResNet prerequisites`) |
|---|---|
| ![Bridge Finder](docs/images/bridge-finder.jpg) | ![Reading Path](docs/images/reading-path.jpg) |

| Graph Explorer (`Cytoscape neighborhood`) | Paper Detail (`Abstract, metadata & notes`) |
|---|---|
| ![Graph Explorer](docs/images/citation-graph.jpg) | ![Paper Detail](docs/images/paper-detail.jpg) |

| Research Map (`12 LSA + t-SNE clusters`) | Trends (`Dataset breakdown & yearly bars`) |
|---|---|
| ![Research Map](docs/images/research-map.jpg) | ![Trends](docs/images/trends.jpg) |

| Author Profile (`Ink-dot timeline & co-authors`) | Collections (`CRUD, ACID copy & trigger log`) |
|---|---|
| ![Author Profile](docs/images/author-network.jpg) | ![Collections](docs/images/collections.jpg) |

---

## Architecture & Database Design

- **Database:** **MySQL 8** (InnoDB, `utf8mb4`, `FULLTEXT` search) — **19 tables in 3NF**, **20 foreign keys**, **13 CHECK constraints**, and **22 stored programs** (`5` views, `3` functions, `5` stored procedures, `7` triggers, and `2` scheduled events).
- **Backend:** **Python 3.12**, FastAPI, `mysql-connector-python`, `httpx`, `scikit-learn`, `numpy` — parameterized SQL and `callproc` calls with clean MySQL-to-HTTP error mapping (`1062 → 409`, `3819 → 422`, `1452 → 404`, `SIGNAL → 400`).
- **Frontend:** **React 19**, Vite, React Router, TanStack Query, Cytoscape.js (`fcose`), Recharts — custom **Ink & Paper** design system documented in [frontend/design/DESIGN_CONTRACT.md](frontend/design/DESIGN_CONTRACT.md).
- **Dataset:** Imported live from the open [OpenAlex](https://openalex.org) API (no API key required). A default seed import (`--per-term 20` across 6 ML/neuroscience/robotics terms) produces **~5,450 papers (~5,340 full)**, **~46,500 directed citation edges**, **~64,000 yearly citation-history rows**, and **4,100+ semantically mapped abstracts**.

## Project layout

| Path | Purpose |
|---|---|
| `db/` | `bootstrap.sql`, 3NF `schema.sql`, `routines.sql` (22 stored programs), `seed.sql`, `demo_data.sql`, and 20 analytical queries (`queries.sql`) |
| `backend/` | FastAPI app (`app/`), OpenAlex ingestion & enrichment (`ingestion/`), MySQL PageRank runner (`graphml/`), LSA/t-SNE map builder (`semantic/`), and `pytest` suite (`tests/`) |
| `frontend/` | React + Vite Ink & Paper single-page app (`src/`) and design contract (`design/`) |
| `docs/` | Setup guide, architecture notes, API reference, query results, and screenshots |
| `docker-compose.yml` | Optional MySQL 8.0 container pre-initialized with schema, routines, and seed user |

---

## Quick start

Full setup notes (including sharing dumps and troubleshooting) are in [docs/SETUP.md](docs/SETUP.md).

### 1. Database (MySQL 8)

Either spin up the included Docker container (automatically loads `schema.sql`, `routines.sql`, and `seed.sql`):

```bash
docker compose up -d
```

Or initialize a local MySQL 8 install once as `root`:

```bash
mysql -u root -p < db/bootstrap.sql
mysql -u root -p research_bridge < db/schema.sql
mysql -u root -p research_bridge < db/routines.sql
mysql -u root -p research_bridge < db/seed.sql
```

### 2. Backend & Data Pipeline

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env               # Windows: copy .env.example .env (set DB_PASSWORD)

# Populate from OpenAlex & build the intelligence layer (~5 min total)
python -m ingestion.run_import --per-term 20
python -m ingestion.enrich
python -m graphml.build
python -m semantic.build

# Optional: load sample collections, notes, and trigger-logged activity
mysql -u root -p research_bridge < ../db/demo_data.sql

# Start the API server
python -m uvicorn app.main:app --port 8000
```

### 3. Frontend (in a second terminal)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173> for the web app and <http://localhost:8000/docs> for the interactive OpenAPI documentation.

### Tests

```bash
# Backend end-to-end API & routine tests (from backend/, with MySQL running)
pytest

# Frontend unit tests & lint (from frontend/)
npm test
npm run lint
```

---

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — installation, OpenAlex import, derived layers, and running tests
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 3NF data model, backend layering, and graph/recommendation algorithms
- [docs/API.md](docs/API.md) — REST endpoint reference
- [frontend/design/DESIGN_CONTRACT.md](frontend/design/DESIGN_CONTRACT.md) — Ink & Paper visual system, palette, and motion notes

## Data source

Bibliographic metadata comes from [OpenAlex](https://openalex.org), an open catalog of scholarly works under CC0. ResearchBridge stores only the relational fields it needs and links back to each work by its OpenAlex ID and DOI.

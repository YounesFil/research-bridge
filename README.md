# ResearchBridge

ResearchBridge turns a database of scientific papers and their citations into a map
you can explore. It imports real scholarly metadata from the
[OpenAlex](https://openalex.org) API into a MySQL database and serves it through a
FastAPI backend and a React frontend, with an interactive citation network, author
and topic landscapes, a recommendation engine, and a bridge finder that uncovers how
any two papers are connected.

![ResearchBridge dashboard](docs/images/dashboard.jpg)

## What it does

- **Search** thousands of papers by title and abstract (prefix matching, so results
  appear as you type), filtered by field, year, and citation count.
- **Paper pages** with the abstract, authors, topics, references, citing papers, and
  a live citation-neighborhood graph.
- **Bridge Finder** — pick two papers and see the shortest citation path between
  them, the references they share, and the papers that cite both.
- **Recommendations** — related papers scored by a blend of co-citation,
  bibliographic coupling, topic overlap, and direct citation, each shown with the
  reasons behind it.
- **Reading paths** — turn any paper into an ordered reading list that runs from the
  foundational work up to the paper itself, built from the citation graph.
- **Authors** — researcher profiles with citation impact, h-index, and an
  interactive co-authorship network.
- **Topics and fields** — browse the research landscape, with per-topic trends and
  the topics that overlap.
- **Research map** — every paper placed by the content of its abstract in an
  interactive 2D map of clusters the model finds on its own, with "similar by
  content" suggestions on each paper (LSA embeddings over abstracts).
- **Suggested citations** — graph link-prediction (Adamic-Adar over the citation
  network) that surfaces papers a given work probably should cite.
- **Read the source** — open-access PDF links, per-year citation-history charts,
  author affiliations, and one-click Google Scholar / Semantic Scholar / OpenAlex
  lookups.
- **Collections and notes** to organize papers, and an **insights dashboard** of
  dataset-wide trends.
- A **command palette** (Ctrl/Cmd+K) for quick search across papers, authors, and
  topics.

## Screenshots

| Co-authorship network | Reading path |
|---|---|
| ![Co-authorship network](docs/images/author-network.jpg) | ![Reading path](docs/images/reading-path.jpg) |

![Citation neighborhood](docs/images/citation-graph.jpg)

The research map — every paper placed by the content of its abstract, colored by cluster:

![Research map](docs/images/research-map.jpg)

## Stack

- **Database:** MySQL 8
- **Backend:** Python 3.12, FastAPI, mysql-connector-python, httpx, scikit-learn
- **Frontend:** React, Vite, React Router, TanStack Query, Cytoscape.js, Recharts
- **Data:** the OpenAlex API (no key required)

The working dataset is about 2,000 papers and 14,000 citations seeded from a set of
machine-learning and neuroscience search terms; the importer can extend it to any
topic.

## Project layout

| Path        | Purpose                                                          |
|-------------|------------------------------------------------------------------|
| `db/`       | schema, routines (views/procs/triggers/events), queries, seed    |
| `backend/`  | FastAPI application, the OpenAlex ingestion pipeline, and tests   |
| `frontend/` | React + Vite single-page app                                     |
| `docs/`     | Setup guide, architecture notes, and API reference               |

## Quick start

Full instructions are in [docs/SETUP.md](docs/SETUP.md). The short version:

```bash
# 1. Create the database and application user (once, as MySQL root)
mysql -u root -p < db/bootstrap.sql
mysql -u root -p research_bridge < db/schema.sql
mysql -u root -p research_bridge < db/routines.sql

# 2. Backend
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env            # set DB_PASSWORD
python -m ingestion.run_import --per-term 25   # populate from OpenAlex
python -m uvicorn app.main:app --port 8000

# 3. Frontend (in a second terminal)
cd frontend
npm install
npm run dev
```

The app runs at <http://localhost:5173> and the API at <http://localhost:8000>
(interactive docs at `/docs`).

## Documentation

- [docs/SETUP.md](docs/SETUP.md) — installation, data import, and running the tests
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — data model, backend layering, and
  the algorithms behind the bridge finder, recommendations, and reading paths
- [docs/API.md](docs/API.md) — endpoint reference

## Data source

Bibliographic data comes from [OpenAlex](https://openalex.org), an open catalog of
scholarly works, under their open license. ResearchBridge stores only the fields it
needs and links back to each work by its identifier.

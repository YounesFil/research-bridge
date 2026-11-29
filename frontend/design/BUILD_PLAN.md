# Ink and paper frontend: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the React frontend to the approved design contract without losing any function and without touching the backend.

**Architecture:** Keep the existing global stylesheet and utility class names, and redefine them on the new tokens so all thirteen pages inherit the theme at once. Add two pages (Papers, Trends) and one component (Landscape); put the logic that can be wrong (URL ⇄ filters ⇄ API parameters, landscape geometry) in pure modules with tests.

**Tech stack:** React 19, React Router 7, TanStack Query 5, Vite 8, Cytoscape, Recharts. Tests use Node's built-in runner (`node --test`), so no new dependency.

**Spec:** `frontend/design/DESIGN_CONTRACT.md`. Reference implementation of the look and behaviour: `frontend/design/prototype.html`.

## Global constraints

- No backend, SQL or endpoint changes. Existing endpoints only.
- No new npm dependencies.
- At most 3 API requests in flight from one fan-out (the pool holds 5).
- Six type sizes only, as CSS tokens: 42, 22, 19, 17, 15, 13.5. No inline `fontSize` numbers.
- Cinnabar `#a8321f` only for: seal, sun, "you are here" marks, the primary button, errors.
- Sentence case. No all-caps, no letter-spaced labels, no gradients, shadows, glows, spinners or shimmer.
- Text colours on rendered paper (`#ede5d4`) stay ≥ 4.5 : 1.
- Every route that works today works after each task.

## Review focus

1. **The API is down or returns 500.** The list shows "Couldn't load papers", keeps the search, offers Try again. Test: `usePaperPages` error path rendered in the browser with the API stopped (Task 3 verification).
2. **The landscape's requests fail.** The page works without the painting. Test: Task 3 verification with `/topics/fields/*` blocked.
3. **A hand-edited URL** (`?from=abc&min=-5&to=99999`). Bad values are dropped, nothing crashes. Test: `parseFilters` cases in Task 2.
4. **Reversed years** (`from=2024&to=2016`). No request; the caption says which is after which. Test: `yearsReversed` in Task 2.
5. **Thin data:** a paper with no title, year or authors; a field or dataset with zero papers in range. Rows still render; geometry has no `NaN`. Tests: `paperMeta` and `layoutLandscape` all-zero case in Task 2.

---

### Task 1: Theme and shell

**Files:** modify `index.html`, `src/index.css`, `src/components/Layout.jsx`, `src/components/ui.jsx`; delete `src/App.css` (unused Vite template).

**Produces:** the token names of the contract; legacy variable aliases (`--text`, `--text-dim`, `--text-faint`, `--accent`, `--border`, `--border-strong`, `--surface*`, `--danger`, `--amber`, `--radius`, `--bg-grid`, `--shadow-lg`) so existing JSX keeps working; restyled legacy classes (`.card`, `.btn` and its variants, `.input`, `.select`, `.badge`, `.tag`, `.state`, `.skeleton`, `.kbd`, `.palette*`, `.menu`, `.avatar`, `.path-node`, `.score-*`); new classes copied from the prototype (`.masthead`, `.brand`, `.seal`, `.nav`, `.sep`, `.letterhead`, `.skip`, `.hero`, `.opening`, `.search`, `.try`, `.scroll`, `.cap`, `.years`, `.atleast`, `.seg`, `.tally`, `.cols`, `.ledger`, `.entry`, `.more`, `.margin`, `.fields`, `.colophon`, `.message`, `.trends`, `.two`, `.bars`, `.yearly`, `.rank`); SVG filters `#rough` and `#brush` mounted once in `Layout`.

- [ ] Fonts: Newsreader (ital, opsz, 300–700) and LXGW WenKai TC; remove Inter and Source Serif 4.
- [ ] Rewrite `index.css`: tokens, texture, base, legacy classes on new tokens, prototype classes.
- [ ] `Layout.jsx`: skip link, seal + wordmark, nav in three groups (Papers, Authors, Topics, Trends | Map, Graph, Bridge, Reading path | Collections) with words only, the existing ⌘K trigger kept, filter defs.
- [ ] `ui.jsx`: `Loading`, `ErrorState`, `EmptyState` become `.message` blocks with words; `PageHeader` uses `--t-page`.
- [ ] Verify: each of the 13 routes renders on paper in the serif, no console errors. Commit.

### Task 2: Logic with tests

**Files:** create `src/lib/papersQuery.js`, `src/lib/landscape.js`, `src/lib/papersQuery.test.js`, `src/lib/landscape.test.js`; modify `src/lib/fields.js`, `package.json` (`"test": "node --test src/lib/"`).

**Produces:**

- `fields.js`: `shortField(name: string): string` ("Biochemistry, Genetics and Molecular Biology" → "Biochemistry & Genetics", "Economics, Econometrics and Finance" → "Economics & Finance", "Business, Management and Accounting" → "Business & Management", anything else unchanged).
- `papersQuery.js`:
  - `FILTER_KEYS = ["q", "field", "from", "to", "min"]`, `PAGE_SIZE = 30`
  - `parseFilters(sp: URLSearchParams): Filters`, all strings; `from`/`to` kept only if an integer 1000–2100; `min` only if a positive integer; `q` trimmed.
  - `yearsReversed(f: Filters): boolean`
  - `toApiParams(f: Filters, offset: number): object` with keys `q, field, year_from, year_to, min_citations, limit, offset`, empty ones omitted.
  - `toSearchParams(f: Filters): URLSearchParams`, non-empty keys only, in `FILTER_KEYS` order.
  - `statusSentence(total: number, f: Filters): string`
  - `paperMeta(paper): string`
- `landscape.js`:
  - `Y0 = 1965`, `Y1 = 2025`
  - `buildSeries(fields: {name, trend: {year, paper_count}[]}[], keep = 8): { fields: {name, raw: number[]}[], layers: {name, label?, members: string[], smooth: number[]}[] }`; fields past `keep` are summed into one layer named `""`, labelled "Smaller fields".
  - `curvePath(points: [number, number][]): string`
  - `layoutLandscape(layers, width, height): { x(year), yearAt(px), ground, ranges: {name, label, members, t, base, line, area, summit, reach, blur, alpha, rgb}[], backLine }`; constants as in the prototype (axis 26, step ≤ 12 and ≤ 0.34·H/n, exponent 0.45, top reserve 34).

- [ ] Write the tests first. Required cases:
  - `parseFilters("?q=%20attention%20&from=abc&to=99999&min=-5&field=Neuroscience")` → `{q: "attention", field: "Neuroscience", from: "", to: "", min: ""}`
  - `yearsReversed({from: "2024", to: "2016"})` is `true`; with either empty it is `false`
  - `toApiParams({q: "", field: "Medicine", from: "1998", to: "", min: "50000"}, 30)` → `{field: "Medicine", year_from: "1998", min_citations: "50000", limit: 30, offset: 30}`
  - `toSearchParams` then `parseFilters` round-trips a full filter set
  - `statusSentence(34, {from: "1998", to: "2016", min: "50000"})` → `"34 papers, 1998–2016, cited 50,000+ times · most cited first"`; `statusSentence(1, {q: "x"})` → `"1 paper for “x” · best match first"`; `statusSentence(0, {q: "x"})` → `"0 papers for “x”"`
  - `paperMeta({authors: ["A","B","C","D","E","F"], fields: ["Business, Management and Accounting"]})` → `"A, B, C, D, and 2 more · Business & Management"`; `paperMeta({})` → `""`
  - `buildSeries` with 10 fields and `keep = 8` gives 9 layers, the last with 2 `members`
  - `layoutLandscape` on all-zero layers: every number in every `line` is finite; `yearAt(x(1990)) === 1990`; `yearAt(-50) === 1965`
- [ ] Run `npm test`, see them fail; implement; run again, all pass. Commit.

### Task 3: Papers page

**Files:** create `src/pages/Papers.jsx`, `src/components/Landscape.jsx`; modify `src/api/hooks.js`, `src/App.jsx`; delete `src/pages/Dashboard.jsx`, `src/pages/Search.jsx`, `src/components/PaperCard.jsx`.

**Consumes:** everything Task 2 produces.

**Produces:**
- `usePaperPages(filters)`: `useInfiniteQuery`, key `["papers", filters]`, 30 per page, previous data kept while refetching, disabled when `yearsReversed`.
- `useLandscapeData(fieldNames: string[])`: one query that calls `api.field` three at a time, returns `buildSeries(...)`.
- `<Landscape layers from to litField topPaper totals fieldSeries onYears(from, to) onRead(text | null) />`
- Routes: `/` → Papers; `/search` → `<Navigate to={"/" + location.search} replace />`.

- [ ] Filter state is the URL (`useSearchParams`): typing replaces the entry, every other filter change pushes one.
- [ ] Behaviour matches the prototype: 250 ms debounce, Enter searches at once, `/` focuses search, Try examples, Clear filters, Show N more, density remembered in `localStorage["rb-density"]`, visited rows muted, landscape drag and click-to-clear, field hover inks its range, backwards years explained in the caption.
- [ ] Verify in the browser at 1280 and 375: the checks from the prototype session (search, each filter, Back, drag, empty, error with API stopped, landscape blocked). Commit.

### Task 4: Trends page

**Files:** create `src/pages/Trends.jsx`; modify `src/App.jsx`.

- [ ] Totals sentence, papers by field (stroke bars + value), papers by year (bars, axis, readout), most cited within the library (15), papers spanning the most fields (15), using `useStats`, `useFields`, `useTrends`, `useInfluential`, `useCrossField`. Route `/trends`.
- [ ] Verify against the old dashboard: same numbers. Commit.

### Task 5: Sweep the other pages

**Files:** every `src/pages/*.jsx` and `src/components/*.jsx` with inline sizes or colours; `src/lib/fields.js`.

- [ ] Replace inline `fontSize: N` by token: N ≤ 13.5 → `--t-note`; ≤ 15.5 → `--t-meta`; ≤ 17.5 → `--t-body`; ≤ 20 → `--t-entry`; ≤ 27 → `--t-head`; larger → `--t-page`. Remove `textTransform: "uppercase"` and `letterSpacing` from inline styles.
- [ ] Charts (`MiniTrend`, `ResearchMap`) and the graph (`CitationGraph`, `Bridge`): ink marks, hairline grids, page typeface, cinnabar for the selected node only.
- [ ] Field and cluster colours: step a palette against `#ede5d4` and run the dataviz validator until it passes; classes beyond what passes fold into ink grey. If none passes, fields and clusters are told apart by label only and the contract is updated to say so.
- [ ] Verify each route. Commit.

### Task 6: Finish

- [ ] `npm test`, `npm run lint`, `npm run build`, backend `pytest` all pass.
- [ ] Delete `frontend/design/prototype.html`; update the contract's status line.
- [ ] Commit.

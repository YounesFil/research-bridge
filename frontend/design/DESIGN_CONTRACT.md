# ResearchBridge design contract: ink and paper

**Status: built.** Approved on 2026-11-29 and implemented in `frontend/src/`, every page.

The design was first worked out in a standalone prototype, which was deleted once the theme
landed; it is in the git history of this folder (`prototype.html`) if a comparison is ever needed.

This document is the agreement the implementation is checked against. If the code and this
document disagree, one of them is a bug.

---

## 1. Priorities

When two rules pull against each other, the earlier one wins.

1. **No function is traded away.** Everything the current app can do, it can still do. Functions may
   move to a page whose job they fit better; they may not disappear.
2. **The subject stands out.** The subject of this site is papers, and the way to them is the search
   box. On every screen size those two carry the most visual weight.
3. **It is easy to use.** Section 9 lists the heuristics and how each is met. A rule that looks good
   and tests badly loses.
4. **Least visual and attention stress.** One accent colour with four uses, six type sizes, hairlines
   instead of boxes, nothing that moves on its own.
5. **It looks made, not generated.** Paper, ink, and one good typeface. No template patterns
   (section 5 names them).

## 2. The idea

Ink on xuan paper.

- **Type is printed.** One literary serif for everything. Roman is the record; italic is the voice in
  the margin (hints, placeholders, the reader's own notes).
- **Marks are made by hand.** A red-pencil ring round the chosen filter, one pen stroke under the
  current page, a highlighter over matched words, a stamped seal, and a dry brush stroke wherever
  a quantity is drawn.
- **The data is the picture.** Papers per year in each field are painted as an ink landscape: one
  mountain range per field, pale and far for the largest, dark and near for the smallest, with a
  cinnabar sun over the year of the most-cited paper. It is also the year filter.

Straight lines are things that were printed (rules, field borders). Irregular lines are things
someone drew. Do not mix them up: a wobbly border on a text field is wrong, a ruler-straight
"you are here" stroke is wrong.

## 3. One page, one job

| Page | Its one job | What is on it |
|---|---|---|
| **Papers** `/` | Find a paper | Search, four filters (field, years, minimum citations, plus the search text), the list |
| **Trends** `/trends` (new route) | Read the exact numbers | Totals, papers by field, papers by year, most cited within the library, papers spanning the most fields |
| Authors, Topics | Browse by person / by subject | Unchanged |
| Map, Graph, Bridge, Reading path | One tool each | Unchanged |
| Collections | What you saved | Unchanged |
| Paper `/paper/:id` | Read one paper | Unchanged |

The navigation shows these in three groups separated by a hairline: **Papers · Authors · Topics ·
Trends** | **Map · Graph · Bridge · Reading path** | **Collections**. The existing ⌘K command
palette and its trigger in the header stay on every page.

### Nothing is lost

| Today | Where it lives after |
|---|---|
| Dashboard hero buttons (Explore, Bridge Finder) | Papers is the explore page; Bridge is in the navigation |
| Dashboard totals (papers, citations, authors, topics) | Trends, first line; papers and citations also in the Papers footer |
| Six feature cards | Navigation (Reading path was missing from it and is added) |
| "Papers by field" chart | Trends (exact bars); also the Fields index on Papers, with counts |
| "Publications by year" chart | Trends (exact bars); also the landscape on Papers, with a per-year readout |
| "Most influential" list (15) | Trends |
| "Cross-field bridges" list (15) | Trends |
| Search page: text search, live as you type | Papers |
| Search page: field filter | Papers, Fields index |
| Search page: "from year" filter | Papers, year fields and dragging on the landscape; a "to year" is added |
| Search page: minimum citations filter | Papers, "Cited at least" |
| Search page: previous / next pager | Papers, "Show 30 more" (earlier results stay on the page) |
| `/search` URL | Redirects to `/` keeping its parameters |

Added, none of it needing backend or SQL changes: the search state lives in the URL (shareable,
survives reload, Back undoes the last filter), "Clear filters", a "Titles only" density, `/` to jump
to search, retry on failure, visited papers shown muted.

## 4. Tokens

The `:root` block of `src/index.css` is the source. Colours that a canvas or chart library needs
as literals are mirrored in `src/lib/palette.js`. Values here are the ones measured in the browser.

### Colour

Contrast is measured against the **rendered** paper, `#ede5d4`, not the token: the texture darkens
the base colour, so checking against `#f6f0e1` overstates every ratio.

| Token | Value | Job | Contrast on rendered paper |
|---|---|---|---|
| `--paper` | `#f6f0e1` | The sheet | n/a |
| `--sheet` | `rgba(255,253,247,.7)` | Anything you type into | n/a |
| `--wash` | `rgba(112,84,38,.09)` | Hover and pressed | n/a |
| `--rule` / `--rule-strong` | ink at 13% / 34% | Hairline between rows / under a heading | decorative |
| `--ink` | `#221d19` | Text | 13.3 : 1 |
| `--ink-soft` | `#554d45` | Authors, years, fields | 6.6 : 1 |
| `--ink-faint` | `#675e54` | Hints, placeholders, field borders | 5.1 : 1 |
| `--cinnabar` | `#a8321f` | See the four uses below | 5.3 : 1 |
| `--indigo` | `#2a4878` | Links, focus ring, the reader's notes | 7.3 : 1 |
| `--malachite` | `#2e6148` | Open access, success | 5.7 : 1 |
| `--highlight` | `rgba(236,196,72,.55)` | Highlighter and text selection only | n/a |

Text set on cinnabar (the primary button, the seal) is `#fffaf0`, 5.9 : 1.

**Cinnabar has four uses and no others:** the seal, the sun, "you are here" marks (the stroke under
the current page, the ring round the chosen filter, the edges of the chosen years), and the one
primary action on a view. Errors borrow it. If a fifth use seems necessary, remove one first.

### Type

One family: **Newsreader** (Google Fonts, variable, optical sizes). Fraunces and Literata were the
alternatives considered; switching is a one-line change to `--font` and the font link in `index.html`. Chinese falls back to LXGW WenKai.
The reference was the serif in Claude's greeting; that typeface is proprietary, so this is the closest
open one.

| Token | Size / weight | Use |
|---|---|---|
| `--t-page` | 42 / 350, tracking −0.02em | Page title, once per page |
| `--t-head` | 22 / 500 | Section heading |
| `--t-entry` | 19 / 550 | Paper title in a list, search input |
| `--t-body` | 17 / 400 | Body, abstracts, numbers in a list |
| `--t-meta` | 15 / 400 | Authors, years, fields, controls |
| `--t-note` | 13.5 / 400 | Captions, counts, column labels. Nothing is smaller |

Rules: sentence case everywhere; no all-caps and no letter-spaced labels; italic only for the
"hand" (hints, placeholders, notes, one emphasised phrase in a page title); numbers that line up
in columns use `tabular-nums`; running text is at most 68 characters wide.

Sizes are tokens. No component sets a numeric `fontSize`; a route-by-route check of rendered text
found nothing under 13.5px and nothing in capitals.

### Shape, texture, marks

- Radius is 5px on things you click or type in, and nowhere else. No shadows, with one exception:
  a floating layer (command palette, tooltip) is a solid `--paper` slip with a 1.5px ink border.
- Paper texture is three tiled SVG noise layers in CSS (grain, tone, fibres). No image files.
  Rasterising all three costs about 120 ms once. Never `background-attachment: fixed`, never animated.
- `--stroke` is one brush-stroke shape used as a CSS mask. Every drawn quantity uses it.
- The seal and the sun share one roughening filter (`#rough`). The landscape has its own (`#brush`).

## 5. Rules

**Always**

- One page title per page. One primary (cinnabar) button per view, at most.
- Lists are rows separated by hairlines, with column labels once at the top. Not cards.
- A control sits beside the thing it controls (the year fields sit under the landscape).
- Every state has words: loading ("Loading papers…", with the old list dimmed in place),
  nothing found, something broke. Each of the last two offers the way out as a button.
- Anything shown on hover is also available without hovering.
- Links are indigo and underlined. Buttons have a border or a fill. Fields have a border and a
  lighter ground. Nothing else looks clickable.

**Never**

- Gradients, glows, glass, drop shadows, or a dark theme. (Decide dark mode later, as its own design.)
- A hero with a tagline and two buttons, stat tiles, a grid of feature cards, icon tiles, pill badges.
- An icon standing in for a word in the navigation. Icons may accompany a word inside a control.
- Skeleton shimmer, spinners, anything that loops, anything that moves while the reader is still.
  Motion answers the reader; its rules are in section 16.
- Handwriting or script typefaces. The first prototype used them; titles became slow to scan.
- A second accent colour for emphasis. Emphasis is weight, size, or position.

## 6. The Papers page

Order of visual weight, strongest first: **search box → paper titles → page title → everything
else.** The landscape is ambience and a filter; it must never be darker or larger than the list.

Measured in the app:

| | First paper starts at | Papers above the fold |
|---|---|---|
| 1280 × 900, detailed | 417 px | 6–7 |
| 1280 × 900, titles only | 417 px | 12 |
| 375 × 812 (phone) | 773 px | The first row starts on screen, under search, filters and the landscape |

### Opening

- Title: "What are you reading *this morning?*" (or *this afternoon?* / *tonight?* by the clock).
  One line on a desktop.
- Search box: 54px tall, 1.5px ink border, magnifier, a `/` key hint that disappears once you type.
  Results update 250 ms after typing stops; Enter searches at once.
- "Try" with three example searches that are known to return results.

### The landscape

- **Data:** papers per year, 1965–2025, for each field. The eight largest fields get a range each;
  the remaining fields are summed into the nearest foothills, so every field lights something.
- **Scale:** all ranges share one scale, height ∝ (papers ÷ busiest year)^0.45. It is an impression,
  not a chart to read values off. Exact values are in the hover readout and on Trends, and the
  caption says what it is.
- **Painting:** largest field farthest back in the palest ink; each nearer range sits lower and darker.
  Ink is laid along the ridge and bleeds downward, so bare paper shows between ranges. The left
  edge fades into the paper where the early years are nearly empty. The sun sits behind the far
  range at the year of the most-cited paper and links to it.
- **It is the year filter.** Drag across it to choose years; the chosen span stays in ink and the rest
  is veiled; a click clears it. The two year fields under it do the same thing by keyboard and stay
  in sync. Pointing at it shows a hairline and "2013 · 254 papers" in the caption.
- **It is the legend of the field index.** Pointing at or choosing a field inks in its range and
  names it.
- **If it cannot load,** it is removed and the page works without it.
- **Cost:** it needs 13 requests. The API's connection pool holds 5 and returns 500 when it is
  exhausted, so the page sends them three at a time (section 12).

### The list

- Columns: number, paper (title, then authors and field), year, cited by. Labels once at the top.
- "Cited by" is the number plus one brush stroke, √-scaled against the most-cited paper on the
  page, at 40% ink so the column reads as texture until you look at it.
- The status line always says what you are looking at:
  "34 papers, 1998–2016, cited 50,000+ times · most cited first". "Clear filters" appears beside it
  whenever any filter is on.
- On a wide window (≥ 1340px) the numbers hang in the margin so titles align with the page title
  and the search box.
- "Show 30 more" appends; the line beside it says "60 of 7,413 shown".
- "Detailed / Titles only" is remembered on the device.

### The margin

The Fields index: every field with its count, "All fields" first. The chosen one is heavier, darker,
and ringed. On a phone it becomes one swipeable row above the list.

## 7. Components

| Component | Spec |
|---|---|
| Primary button | Cinnabar fill, `#fffaf0` text, 40px tall, 5px radius |
| Button | 1.5px ink border, transparent, wash on hover |
| Quiet action | Looks like a link (`Clear filters`) |
| Text field | 1px `--ink-faint` border, `--sheet` ground, italic placeholder, 32–40px tall |
| Segmented control | 1px border; the chosen side is wash + weight 600, not a dark fill |
| Tag | Plain text with a small dot. No pill, no border |
| Highlight | Highlighter band over the lower half of matched words |
| Message | Heading at `--t-head`, one sentence, one button. Set on the page, not in a box |
| Focus | 2px indigo outline, 2px offset, on everything focusable |
| Skip link | "Skip to the papers", first in the tab order |

Targets are at least 32px tall on a desktop and 44px on a phone.

## 8. Charts and graphs

- Trends uses plain marks in one ink: brush-stroke bars with the value written beside each, and
  thin bars per year with a labelled axis, gridlines as hairlines, and a readout. No legend is needed
  because nothing is encoded in colour.
- Map, Graph, Bridge and author networks draw on the bare paper: nodes are ink, edges are ink at
  about a third strength, labels are the page typeface, the selected node is cinnabar.
- **Categorical colour: four hues, and no more.** `#2a4f9e` azurite, `#c9661e` ochre, `#7d6fd0`
  violet, `#008a72` malachite (`src/lib/palette.js`). This exact set passes the palette validator
  against the rendered paper with every pair checked: lightness band, chroma floor, colour-blind
  separation (worst ΔE 9.8), normal-vision separation, contrast ≥ 3 : 1. A search for a fifth hue
  that keeps it passing found only glaring blues and cyans, so the set stops at four. An earlier
  set of eight "pigment" colours failed four of the five checks and was never used.
- **More than four classes get a second mark shape, not a fifth colour.** The research map has
  twelve clusters: four hues by three shapes (circle, diamond, triangle), with a numbered legend
  and the cluster number in the tooltip.
- **Graph nodes:** what you chose is cinnabar; its two kinds of neighbour are azurite and ochre
  (references and collaborators; citing papers and shared references). Edges are ink at 30%.
- **Fields have no colour.** There are more than a dozen, each always shown with its name, so the
  dot beside a field is a plain ink bullet.

## 9. Usability checklist

Each line is something a reviewer can check in the running page.

**Nielsen's ten**

1. *Visibility of status:* the status line states count, filters and order; the list dims while loading;
   "60 of 7,413 shown".
2. *Match with the real world:* plain words (Papers, Cited by, Years); a ledger; a timeline you drag.
3. *User control and freedom:* Clear filters; a click clears the years; Back undoes one filter at a time.
4. *Consistency and standards:* search box looks like one, `/` focuses it, links are underlined,
   the same row design on every list.
5. *Error prevention:* year fields accept only years; a reversed range is caught before the request.
6. *Recognition over recall:* all fields listed with counts; example searches; the chosen filters are
   written out; visited papers are muted.
7. *Flexibility and efficiency:* `/`, ⌘K, drag for years, type for years, Titles only, shareable URLs.
8. *Aesthetic and minimalist:* two blocks on the page (opening, list); one accent; six sizes.
9. *Help with errors:* "2024 is after 2016. Swap the two years."; "Couldn't load papers" + Try again,
   and the search is kept.
10. *Help:* every tool link has a one-line description (title text); the landscape has a caption.

**Shneiderman's eight** add: *closure* (every action ends in a stated result, including "No papers
match"), *easy reversal* (above), *the reader is in control* (nothing changes unless they act), and
*low memory load* (the page states its own filters).

**Attention:** Fitts (targets ≥ 32 / 44px, the primary control is the largest), Hick (navigation is
nine words in three groups; one primary action), proximity (a control sits with what it controls),
figure and ground (the list is the darkest, densest area; the landscape is the palest).

## 10. Accessibility and performance

- Every text colour is at least 4.5 : 1 on the rendered paper (section 4).
- Keyboard: skip link, visible focus everywhere, the year fields replace dragging, the field index
  replaces pointing at the landscape.
- Screen readers: the status line and the landscape caption are live regions; the landscape has a
  text alternative; column labels are hidden from the tree because each row is read as a sentence.
- Texture and landscape are rendered once, then only repainted on resize or a change of filter.
- Fonts load from Google Fonts as the app already does. If the demo may run offline, self-host the
  one chosen family.
- Verified in the app: all 13 routes render without runtime errors; no horizontal overflow at
  375px and 1280px; a hostile search string renders as text; a hand-edited address with bad
  values does not crash; with the API stopped the list says so and offers Try again.
- Tests: `npm test` runs the URL ⇄ filter ⇄ API mapping and the landscape geometry (17 cases).

## 11. Approaches considered

1. **Re-skin only:** swap the colour and font tokens and keep the dashboard layout. Cheapest, and
   it keeps the problem: the home page is about the site, not about papers.
2. **Handwriting on a notebook page:** script typefaces, ruled red lines, margin notes. Built first
   as a throwaway. Rejected: titles were slow to scan and the red rules were noise.
3. **Ink and paper, pages with one job each (this document).** A serif for reading, hand-made
   marks for state, the dataset painted as a landscape, the dashboard's content moved to Trends.
4. **A hand-drawn rendering library** (Rough.js or similar) for every shape. Rejected: a new
   dependency, and jitter on every control is more stress, not less.

## 12. Constraints and things found on the way

- **No SQL in this work.** The course requires all SQL to be written by students without an LLM.
  Everything here uses existing endpoints. Two things would be better with new queries, and are
  left for the team: a sort control for the list (the API only orders by citations or relevance),
  and one endpoint returning papers per year per field (the landscape currently needs 13 calls).
- **The API's connection pool is 5** (`backend/app/db.py`). Thirteen simultaneous requests
  returned `PoolError: pool exhausted` as HTTP 500, and a 500 carries no CORS header, so the
  browser reports it as a CORS failure. The landscape therefore asks for three fields at a time
  (`useLandscapeData`). Any other page that fans out, or a demo with several tabs open, can still
  hit this.
- `/discover/map` and `/graph/influential` return 500 until their tables are built (see `docs/SETUP.md`).

## 13. Decisions made for you, yours to overrule

1. **The subject is papers and the search box.** If you meant something else by "the subject must
   stand out", the hierarchy in section 6 changes.
2. **Typeface: Newsreader.** Fraunces is softer and more hand-cut; Literata is sturdier.
3. **Paper: xuan (grain, tone, fibres).** The alternative is plain grain only.
4. **The seal reads "RB".** It could carry Chinese characters instead; the team is mixed, so it is
   Latin for now.
5. **The dashboard becomes Trends** rather than staying on the home page.
6. **Light theme only.**
7. **The time-of-day greeting** as the page title.

## 14. Every other page

Every page is built from the same few pieces (`src/components/Page.jsx`), so each one reads the
same way: a breadcrumb, the title, the page said in one sentence of prose with its numbers in
ink (instead of stat tiles), then sections of ruled ledgers, with a margin index on the right.

| Kind | Pages | Shape |
|---|---|---|
| Index | Papers, Topics, Authors, Collections | Search, the ledger (largest or most cited first, a stroke for the measure, "Show 30 more"), a margin index that filters it. Filters live in the URL. |
| Detail | Paper, Author, Topic, Field | Breadcrumb, title, one-sentence summary, an ink drawing of the thing over time, its ledger, a margin index of what it is linked to. |
| Tool | Graph, Bridge, Reading path | A sentence-shaped form ("From ___ To ___"), results that appear as soon as the form is complete, the answer written out before it is drawn. With nothing chosen, an example to try. |

The ink drawings, all one family:

- **The landscape** (Papers): every field as a range, the year filter.
- **One range** (`InkRange`: a topic's or field's papers per year, a paper's citations per year):
  a linear scale, the busiest year marked, a readout under the pointer, and "Show the numbers"
  for the exact counts.
- **A career** (`CareerStrip`, Author): one mountain whose height is papers per year, and each
  paper a moss dot (苔点) on it, larger and in denser ink the more it is cited.
- **Networks** (Graph, Bridge, a paper's and an author's neighbourhood): dots on a log scale of
  citations, only the most cited eight and whatever you choose carry a name; the rest name
  themselves under the pointer.
- **Paths** (Bridge, Reading path): stops along an ink rail; the papers you chose are cinnabar.

Rules added while building them:

- Suggestion lists (related, similar, might have cited) never show the paper itself and show each
  title once: OpenAlex holds some papers twice under two ids.
- Counts say what they count: "Cited by 528 in this library, most cited first", "Show 100 of 528"
  when the API returns fewer than exist.
- Anything that cannot be undone asks first, in words, beside the thing (deleting a collection or a
  note). Taking a paper out of a collection can be put back.
- A detail page marks its section in the navigation: a paper under Papers, a person under Authors,
  a topic or field under Topics.

## 16. Motion

Things move only in answer to the reader: opening a page, choosing a filter, asking for more,
pointing. Nothing loops and nothing moves on its own. One easing, `--ease`
(cubic-bezier(0.22, 0.8, 0.24, 1): quick to start, slow to settle, like ink soaking in), and three
durations: `--m-quick` 140 ms (hover, press), `--m-settle` 320 ms (things arriving),
`--m-draw` 700 ms (a stroke being drawn). All of it is in section 11 of `src/index.css`.

| Moment | What moves |
|---|---|
| Changing page | A view transition: the old page fades, the new one settles up 5 px. The masthead stays still, the cinnabar stroke under the current section slides to its new word, and a title you click flies into place as the next page's heading. The router loads a page's code before switching, and every page's code is fetched once the first page is idle, so the switch never shows a blank. |
| Opening a link | Resting the pointer on a paper, author, topic or field for 120 ms fetches its data, so the page and its title are ready when clicked. |
| A list arriving | Rows ink in one after another (24 ms apart, at most 14 steps); each stroke is drawn from its number outward; a stroke that changes length eases to it. Rows already shown do not move. |
| Choosing a filter | The red-pencil ring is drawn round the word. |
| The landscape | Painted as the page opens: far ranges first, near hills after, then the sun. |
| Ink charts | The ridge is drawn left to right, the wash soaks in under it, then the busiest year is marked. On an author's page the moss dots land year by year. |
| Paths | The rail is drawn downward and each stop appears on it in turn. |
| Menus, pickers, the command palette | Settle in from 4 px above as they open. |
| Show the numbers | Opens to its height instead of jumping. |
| Saving to a collection | The button gives a small stamp. |
| The graph | It is built once and changed in place: papers pulled in by a click grow out of the paper you clicked and fade in while the network glides to its new layout. |

**Reduced motion.** When the system asks for less motion, the fades, wipes and drawn strokes stay
(they help the eye follow a change) and everything that travels, rises, shrinks, tilts or glides is
removed: the page title and the section stroke jump instead of flying, the graph re-lays out
without gliding. This machine's Windows has animation effects off, so its browsers show this
version; turn them on to see the full one.

**A hidden tab draws no frames,** so graph fades are also finished by a timer: no dot can be left
invisible.

## 15. What is left

- `README.md` and `docs/images/` still show the old dark interface.
- A sort control for the lists and a single papers-per-year-per-field endpoint both need new
  queries, which the team writes (section 12).

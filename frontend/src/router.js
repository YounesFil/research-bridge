import { createBrowserRouter } from "react-router-dom";

import Shell, { FirstLoad, SearchRedirect, ToHome } from "./components/Shell.jsx";

// Pages are code-split so heavy, page-specific dependencies (the Cytoscape
// graph, Recharts) load only when needed. The router fetches a page's code
// before it switches, so the old page stays up until the new one can be drawn
// and the transition between them never shows a blank. Once the first page has
// drawn, the rest are fetched quietly (preloadPages).
const PAGES = {
  papers: () => import("./pages/Papers.jsx"),
  trends: () => import("./pages/Trends.jsx"),
  paper: () => import("./pages/Paper.jsx"),
  graph: () => import("./pages/GraphExplorer.jsx"),
  bridge: () => import("./pages/Bridge.jsx"),
  readingPath: () => import("./pages/ReadingPath.jsx"),
  map: () => import("./pages/ResearchMap.jsx"),
  authors: () => import("./pages/Authors.jsx"),
  author: () => import("./pages/Author.jsx"),
  topics: () => import("./pages/Topics.jsx"),
  topic: () => import("./pages/Topic.jsx"),
  field: () => import("./pages/Field.jsx"),
  collections: () => import("./pages/Collections.jsx"),
};

const page = (load) => async () => ({ Component: (await load()).default });

export const router = createBrowserRouter([
  {
    Component: Shell,
    HydrateFallback: FirstLoad,
    children: [
      { path: "/", lazy: page(PAGES.papers) },
      { path: "/search", Component: SearchRedirect },
      { path: "/trends", lazy: page(PAGES.trends) },
      { path: "/paper/:id", lazy: page(PAGES.paper) },
      { path: "/graph", lazy: page(PAGES.graph) },
      { path: "/bridge", lazy: page(PAGES.bridge) },
      { path: "/reading-path", lazy: page(PAGES.readingPath) },
      { path: "/map", lazy: page(PAGES.map) },
      { path: "/authors", lazy: page(PAGES.authors) },
      { path: "/author/:id", lazy: page(PAGES.author) },
      { path: "/topics", lazy: page(PAGES.topics) },
      { path: "/topic/:id", lazy: page(PAGES.topic) },
      { path: "/field/:name", lazy: page(PAGES.field) },
      { path: "/collections", lazy: page(PAGES.collections) },
      { path: "*", Component: ToHome },
    ],
  },
]);

export function preloadPages() {
  for (const load of Object.values(PAGES)) load();
}

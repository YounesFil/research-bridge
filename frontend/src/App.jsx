import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import Layout from "./components/Layout.jsx";
import { Loading } from "./components/ui.jsx";

// Routes are code-split so heavy, page-specific dependencies (the Cytoscape
// graph, Recharts) load only when a page that needs them is opened.
const Papers = lazy(() => import("./pages/Papers.jsx"));
const Trends = lazy(() => import("./pages/Trends.jsx"));
const Paper = lazy(() => import("./pages/Paper.jsx"));
const GraphExplorer = lazy(() => import("./pages/GraphExplorer.jsx"));
const Bridge = lazy(() => import("./pages/Bridge.jsx"));
const ReadingPath = lazy(() => import("./pages/ReadingPath.jsx"));
const ResearchMap = lazy(() => import("./pages/ResearchMap.jsx"));
const Authors = lazy(() => import("./pages/Authors.jsx"));
const Author = lazy(() => import("./pages/Author.jsx"));
const Topics = lazy(() => import("./pages/Topics.jsx"));
const Topic = lazy(() => import("./pages/Topic.jsx"));
const Field = lazy(() => import("./pages/Field.jsx"));
const Collections = lazy(() => import("./pages/Collections.jsx"));

// The old search page is now the Papers page; old links keep their filters.
function SearchRedirect() {
  return <Navigate to={{ pathname: "/", search: useLocation().search }} replace />;
}

function PageFallback() {
  return (
    <div className="page">
      <div className="container"><Loading /></div>
    </div>
  );
}

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Papers />} />
          <Route path="/search" element={<SearchRedirect />} />
          <Route path="/trends" element={<Trends />} />
          <Route path="/paper/:id" element={<Paper />} />
          <Route path="/graph" element={<GraphExplorer />} />
          <Route path="/bridge" element={<Bridge />} />
          <Route path="/reading-path" element={<ReadingPath />} />
          <Route path="/map" element={<ResearchMap />} />
          <Route path="/authors" element={<Authors />} />
          <Route path="/author/:id" element={<Author />} />
          <Route path="/topics" element={<Topics />} />
          <Route path="/topic/:id" element={<Topic />} />
          <Route path="/field/:name" element={<Field />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

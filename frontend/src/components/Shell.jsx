import { Navigate, Outlet, ScrollRestoration, useLocation } from "react-router-dom";

import Layout from "./Layout.jsx";
import { Loading } from "./ui.jsx";

// Every page sits inside the masthead. New pages open at the top; Back returns
// to where you were.
export default function Shell() {
  return (
    <Layout>
      <Outlet />
      <ScrollRestoration />
    </Layout>
  );
}

// Shown only while the very first page's code arrives.
export function FirstLoad() {
  return (
    <div className="page">
      <div className="container"><Loading /></div>
    </div>
  );
}

// The old search page is now the Papers page; old links keep their filters.
export function SearchRedirect() {
  return <Navigate to={{ pathname: "/", search: useLocation().search }} replace />;
}

export function ToHome() {
  return <Navigate to="/" replace />;
}

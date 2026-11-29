import { Fragment, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import Link from "./Link.jsx";
import { releaseCarried } from "../lib/transition";
import { Search } from "lucide-react";

import CommandPalette from "./CommandPalette.jsx";

// Three groups: browse, tools, yours. Words only; a hint says what each tool is for.
const GROUPS = [
  [
    { to: "/", label: "Papers" },
    { to: "/authors", label: "Authors" },
    { to: "/topics", label: "Topics" },
    { to: "/trends", label: "Trends" },
  ],
  [
    { to: "/map", label: "Map", hint: "Papers laid out by what they say" },
    { to: "/graph", label: "Graph", hint: "Walk the citation network" },
    { to: "/bridge", label: "Bridge", hint: "How two papers are connected" },
    { to: "/reading-path", label: "Reading path", hint: "What to read before a paper" },
  ],
  [{ to: "/collections", label: "Collections" }],
];

// Shared SVG filters: "rough" stamps an edge (seal, sun); "brush" turns clean
// shapes into brushwork (the landscape).
function InkFilters() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <filter id="rough">
        <feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="4" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="3" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id="brush" x="-3%" y="-12%" width="106%" height="124%">
        <feTurbulence type="fractalNoise" baseFrequency=".03 .07" numOctaves="2" seed="5" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" result="d" />
        <feTurbulence type="fractalNoise" baseFrequency=".022 .04" numOctaves="3" seed="14" result="s" />
        <feColorMatrix in="s" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.25 0 0 0 1.6" result="m" />
        <feComposite in="d" in2="m" operator="in" />
      </filter>
    </svg>
  );
}

function openSearch() {
  window.dispatchEvent(new Event("rb:open-search"));
}

// Which navigation item a page belongs to: a paper lives under Papers, a
// person under Authors, a topic or a field under Topics.
const SECTION = [
  [/^\/(paper|search)?(\/|$)/, "/"],
  [/^\/authors?(\/|$)/, "/authors"],
  [/^\/(topics?|field)(\/|$)/, "/topics"],
  [/^\/trends(\/|$)/, "/trends"],
  [/^\/map(\/|$)/, "/map"],
  [/^\/graph(\/|$)/, "/graph"],
  [/^\/bridge(\/|$)/, "/bridge"],
  [/^\/reading-path(\/|$)/, "/reading-path"],
  [/^\/collections(\/|$)/, "/collections"],
];

export default function Layout({ children }) {
  const { pathname, key } = useLocation();
  const section = SECTION.find(([pattern]) => pattern.test(pathname))?.[1];
  // A title carried across a page change gives its name back once the new page is drawn.
  useLayoutEffect(releaseCarried, [key]);
  return (
    <>
      <a className="skip" href="#main">Skip to the content</a>
      <InkFilters />
      <div className="container">
        <header className="masthead">
          <Link to="/" className="brand">
            <span className="seal" aria-hidden="true">RB</span>
            <span>Research<em>Bridge</em></span>
          </Link>
          <nav className="nav" aria-label="Main">
            {GROUPS.map((group, i) => (
              <Fragment key={group[0].to}>
                {i > 0 && <span className="sep" aria-hidden="true" />}
                {group.map(({ to, label, hint }) => (
                  <Link key={to} to={to} title={hint} aria-current={section === to ? "page" : undefined}>
                    {label}
                    {section === to && <span className="mark" aria-hidden="true" />}
                  </Link>
                ))}
              </Fragment>
            ))}
          </nav>
          <button className="search-trigger" onClick={openSearch} aria-label="Search everything">
            <Search size={15} aria-hidden="true" />
            <span className="kbd">{"⌘K"}</span>
          </button>
        </header>
        <div className="letterhead" />
      </div>
      <main id="main">{children}</main>
      <CommandPalette />
    </>
  );
}

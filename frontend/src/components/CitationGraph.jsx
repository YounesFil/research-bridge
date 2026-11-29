import { useEffect, useRef } from "react";
import cytoscape from "cytoscape";
import fcose from "cytoscape-fcose";

import { AZURITE, CINNABAR, FONT, INK, INK_SOFT, MALACHITE, OCHRE, PAPER } from "../lib/palette";

cytoscape.use(fcose);

// Who a node is, in at most three hues per graph: what you chose is cinnabar,
// and the two kinds of neighbour are azurite and ochre.
const ROLE_COLORS = {
  source: CINNABAR,
  target: CINNABAR,
  center: CINNABAR,
  bridge: OCHRE,
  path: OCHRE,
  citing: OCHRE,
  reference: AZURITE,
  collaborator: AZURITE,
  coauthor: AZURITE,
  related: MALACHITE,
};

function nodeSize(count) {
  return Math.min(8 + 5 * Math.log10(1 + (count || 0)), 40); // log scale: 10 citations to 300,000 stay tellable apart
}

function edgeWidth(weight) {
  if (!weight) return 1.2;
  return Math.min(1.1 + Math.sqrt(weight) * 0.9, 6);
}

function shortLabel(title) {
  if (!title) return "";
  return title.length > 42 ? `${title.slice(0, 40)}…` : title;
}

// Only the most cited papers, and whatever you chose, carry a name on the
// drawing; every other name appears when the pointer is on it.
const NAMED = 8;

function toElements(data) {
  if (!data) return [];
  const named = new Set(
    [...(data.nodes || [])].sort((a, b) => (b.cited_by_count || 0) - (a.cited_by_count || 0)).slice(0, NAMED).map((n) => n.id),
  );
  const nodes = (data.nodes || []).map((n) => ({
    data: {
      id: n.id,
      label: shortLabel(n.label),
      size: nodeSize(n.cited_by_count),
      color: (n.role && ROLE_COLORS[n.role]) || AZURITE,
      stub: n.is_stub ? 1 : 0,
      named: named.has(n.id) || ["center", "source", "target"].includes(n.role) ? 1 : 0,
    },
  }));
  const edges = (data.edges || []).map((e, i) => ({
    data: {
      id: `e${i}-${e.source}-${e.target}`,
      source: e.source,
      target: e.target,
      width: edgeWidth(e.weight),
    },
  }));
  return [...nodes, ...edges];
}

function buildStylesheet(directed) {
  return [
    {
      selector: "node",
      style: {
        "background-color": "data(color)",
        width: "data(size)",
        height: "data(size)",
        "background-opacity": 0.8,
        label: "",
        color: INK_SOFT,
        "font-size": 13.5,
        "font-family": FONT,
        "text-outline-color": PAPER,
        "text-outline-width": 2,
        "text-valign": "bottom",
        "text-margin-y": 4,
        "text-max-width": 120,
        "text-wrap": "ellipsis",
        "min-zoomed-font-size": 8,
      },
    },
    {
      selector: "node[stub = 1]",
      style: {
        "background-opacity": 0.45,
        "border-width": 1,
        "border-color": INK_SOFT,
        "border-style": "dashed",
      },
    },
    {
      selector: "edge",
      style: {
        width: "data(width)",
        "line-color": INK,
        "target-arrow-color": INK,
        "target-arrow-shape": directed ? "triangle" : "none",
        "arrow-scale": 0.7,
        "curve-style": "bezier",
        opacity: 0.3,
      },
    },
    { selector: "node[named = 1], node.hover, node.selected", style: { label: "data(label)" } },
    { selector: "node.hover", style: { "background-opacity": 1, "z-index": 10 } },
    {
      selector: "node.selected",
      style: { "border-width": 2.5, "border-color": INK, "border-opacity": 1 },
    },
    { selector: "node:active", style: { "overlay-opacity": 0.1, "overlay-color": INK } },
  ];
}

const LAYOUT = {
  name: "fcose",
  quality: "default",
  animate: false,
  nodeRepulsion: 7000,
  idealEdgeLength: 95,
  padding: 28,
  randomize: true,
};

export default function CitationGraph({ data, height = 460, onNodeTap, selectedId, directed = true }) {
  const containerRef = useRef(null);
  const cyRef = useRef(null);
  const tapRef = useRef(onNodeTap);
  tapRef.current = onNodeTap;

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const cy = cytoscape({
      container: containerRef.current,
      elements: toElements(data),
      style: buildStylesheet(directed),
      layout: LAYOUT,
      minZoom: 0.15,
      maxZoom: 2.5,
      wheelSensitivity: 0.25,
    });
    cy.on("mouseover", "node", (evt) => evt.target.addClass("hover"));
    cy.on("mouseout", "node", (evt) => evt.target.removeClass("hover"));
    cy.on("tap", "node", (evt) => {
      if (tapRef.current) tapRef.current(evt.target.id());
    });
    // Fit once the layout settles, and keep the graph fitted when the container
    // is resized (the element can mount before it has its final dimensions).
    const refit = () => {
      cy.resize();
      cy.fit(undefined, 30);
    };
    cy.one("layoutstop", refit);
    const observer = new ResizeObserver(refit);
    observer.observe(containerRef.current);
    // Safety net: container size can settle a frame or two after mount
    // (lazy-loaded route, card still laying out), so refit once more shortly after.
    const settle = setTimeout(refit, 250);
    cyRef.current = cy;
    return () => {
      clearTimeout(settle);
      observer.disconnect();
      cy.destroy();
    };
  }, [data]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().removeClass("selected");
    if (selectedId) cy.getElementById(selectedId).addClass("selected");
  }, [selectedId]);

  return (
    <div
      ref={containerRef}
      style={{
        width: "100%",
        height,
        borderTop: "1px solid var(--rule-strong)",
        borderBottom: "1px solid var(--rule-strong)",
      }}
    />
  );
}

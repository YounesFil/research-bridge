import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { api } from "../api/client";
import { usePaper, usePaperGraph, useSearch } from "../api/hooks";
import CitationGraph from "../components/CitationGraph.jsx";
import { PageHead } from "../components/Page.jsx";
import PaperPicker from "../components/PaperPicker.jsx";
import { formatNumber } from "../lib/fields";
import { plural, useUrlState } from "../lib/page";
import { AZURITE, CINNABAR, OCHRE } from "../lib/palette";

function mergeGraphs(graphs) {
  const nodes = new Map();
  const edges = new Map();
  for (const g of graphs) {
    for (const n of g.nodes) if (!nodes.has(n.id)) nodes.set(n.id, n);
    for (const e of g.edges) edges.set(`${e.source}->${e.target}`, e);
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

// The network grown from one seed. Remounted when the seed changes, so its
// expansions start fresh.
function Explorer({ seed }) {
  const base = usePaperGraph(seed, 25);
  const [grown, setGrown] = useState([]); // [{ id, graph }]
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null);
  const [failed, setFailed] = useState(false);

  const graph = useMemo(() => (base.data ? mergeGraphs([base.data, ...grown.map((g) => g.graph)]) : null), [base.data, grown]);
  const grownFrom = [seed, ...grown.map((g) => g.id)];
  const node = graph?.nodes.find((n) => n.id === selected);

  const expand = async (id) => {
    setSelected(id);
    if (grownFrom.includes(id)) return;
    setPending(id);
    setFailed(false);
    try {
      const more = await api.paperGraph(id, 18);
      setGrown((list) => [...list, { id, graph: more }]);
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="body wide-margin" style={{ marginTop: 32 }}>
      <div className="list">
        {base.isError ? (
          <div className="message error" style={{ paddingLeft: 0 }}>
            <b>Couldn&apos;t load the network.</b>The server did not answer.<br />
            <button className="btn" type="button" onClick={() => base.refetch()}>Try again</button>
          </div>
        ) : graph ? (
          <CitationGraph data={graph} height={600} onNodeTap={expand} selectedId={selected} />
        ) : (
          <div className="skeleton" style={{ height: 600 }} />
        )}
        <div className="legend">
          <span><i style={{ "--c": CINNABAR }} />Where you started</span>
          <span><i style={{ "--c": AZURITE }} />Papers it cites</span>
          <span><i style={{ "--c": OCHRE }} />Papers citing it</span>
        </div>
      </div>

      <aside className="margin" aria-label="The network">
        <section>
          <h2>Chosen paper</h2>
          {node ? (
            <dl className="facts">
              <div><dt>Title</dt><dd><Link className="link" to={`/paper/${node.id}`}>{node.label || "Untitled paper"}</Link></dd></div>
              <div><dt>Published</dt><dd>{node.year || "Undated"}</dd></div>
              <div><dt>Cited by</dt><dd>{formatNumber(node.cited_by_count)}</dd></div>
              <div>
                <dd style={{ color: failed ? "var(--cinnabar)" : "var(--ink-soft)", fontSize: "var(--t-meta)" }} role="status">
                  {pending === node.id ? "Pulling in its neighbours…" : failed ? "Couldn't load its neighbours. Click it again to retry." : "Its neighbours are in the network."}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="note">Click a paper in the network to choose it. The papers it cites and the papers citing it are added around it.</p>
          )}
        </section>
        <section>
          <h2>This network</h2>
          <p className="note" role="status">
            {graph ? `${plural(graph.nodes.length, "paper")} and ${plural(graph.edges.length, "citation")}, grown from ${plural(grownFrom.length, "paper")}.` : "Loading…"}
          </p>
          <button className="btn sm" type="button" style={{ marginTop: 12 }} disabled={!grown.length} onClick={() => { setGrown([]); setSelected(null); }}>Start over</button>
        </section>
      </aside>
    </div>
  );
}

// One job: walk the citation network outward from a paper, one click at a time.
export default function GraphExplorer() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const seed = get("seed");
  const seedPaper = usePaper(seed || undefined);
  const top = useSearch({ limit: 1 });
  const example = top.data?.items?.[0];

  return (
    <div className="container page">
      <PageHead
        title="Graph"
        summary="Start from one paper and walk outward. Click any paper in the network to pull in the papers it cites and the papers that cite it; a larger dot is a more cited paper."
      >
        <div className="bridge-form" style={{ gridTemplateColumns: "minmax(0, 560px)" }}>
          <div>
            <span className="label">Start from</span>
            <PaperPicker label="Start from" selected={seed ? { paper_id: seed, title: seedPaper.data?.title } : null} onSelect={(p) => set({ seed: p?.paper_id || "" })} placeholder="Search by title" />
          </div>
        </div>
      </PageHead>

      {seed ? (
        <Explorer key={seed} seed={seed} />
      ) : (
        <div className="message" style={{ paddingLeft: 0 }}>
          <b>Choose a paper to start from.</b>
          Its citation neighbourhood appears here.
          {example && (
            <>
              <br />
              <button className="btn" type="button" onClick={() => set({ seed: example.paper_id })}>Start from {example.title}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

import { useSearchParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { useBridge, usePaper, useSearch } from "../api/hooks";
import CitationGraph from "../components/CitationGraph.jsx";
import { Ledger, PageHead, Section, SlimPapers } from "../components/Page.jsx";
import { plural, useUrlState } from "../lib/page";
import PaperPicker from "../components/PaperPicker.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber } from "../lib/fields";
import { CINNABAR, OCHRE } from "../lib/palette";

// Between two papers on the path: which way the citation runs.
function direction(edges, a, b) {
  if (edges.some((e) => e.source === a && e.target === b)) return "cites";
  if (edges.some((e) => e.source === b && e.target === a)) return "is cited by";
  return "is linked to";
}

function Result({ result }) {
  const path = result.path || [];
  const found = result.path_length !== null && path.length > 0;
  const edges = result.graph?.edges || [];
  return (
    <div className="sections">
      <p className="summary" style={{ marginTop: 0 }}>
        {found ? (
          <>These papers are <b>{plural(result.path_length, "step")}</b> apart in the citation network. </>
        ) : (
          <>{result.message || "No citation path joins these two papers within five steps."} </>
        )}
        They share <b>{plural(result.shared_references.length, "reference")}</b>, and <b>{plural(result.co_citations.length, "paper")}</b> in this library {result.co_citations.length === 1 ? "cites" : "cite"} both.
      </p>

      {found && (
        <Section title="The path" aside="following citations from the first paper to the second">
          <ol className="steps rule-top" style={{ paddingTop: 6 }}>
            {path.map((p, i) => (
              <li key={p.paper_id} style={{ "--i": i }}>
                <div className={i === 0 || i === path.length - 1 ? "step chosen" : "step"}>
                  <span className="stop" aria-hidden="true">{i + 1}</span>
                  <div>
                    <span className="role">{i === 0 ? "from" : i === path.length - 1 ? "to" : "by way of"}</span>
                    <Link className="what" to={`/paper/${p.paper_id}`}>{p.title || "Untitled paper"}</Link>
                    <span className="meta">{[p.publication_year, `cited by ${formatNumber(p.cited_by_count)}`].filter(Boolean).join(" · ")}</span>
                  </div>
                </div>
                {i < path.length - 1 && <p className="via">which {direction(edges, p.paper_id, path[i + 1].paper_id)} ↓</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {result.graph?.nodes?.length > 0 && (
        <Section title="The connection, drawn">
          <CitationGraph data={result.graph} height={430} />
          <div className="legend">
            <span><i style={{ "--c": CINNABAR }} />The two papers</span>
            <span><i style={{ "--c": OCHRE }} />Papers between them, or shared by them</span>
          </div>
        </Section>
      )}

      <div className="two">
        <Section title="References they share" aside={plural(result.shared_references.length, "paper")}>
          <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
            {result.shared_references.length ? <SlimPapers papers={result.shared_references} /> : <li className="state"><span>They cite nothing in common here.</span></li>}
          </Ledger>
        </Section>
        <Section title="Papers that cite both" aside={plural(result.co_citations.length, "paper")}>
          <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
            {result.co_citations.length ? <SlimPapers papers={result.co_citations} /> : <li className="state"><span>No paper here cites both.</span></li>}
          </Ledger>
        </Section>
      </div>
    </div>
  );
}

// One job: show how two papers are connected. Choosing the second paper runs it.
export default function Bridge() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const from = get("from");
  const to = get("to");
  const same = Boolean(from && to && from === to);

  const fromPaper = usePaper(from || undefined);
  const toPaper = usePaper(to || undefined);
  const bridge = useBridge(same ? undefined : from || undefined, same ? undefined : to || undefined);
  const top = useSearch({ limit: 2 });
  const [a, b] = top.data?.items || [];

  return (
    <div className="container page">
      <PageHead
        title="Bridge"
        summary="Choose two papers to see how they are connected: the shortest chain of citations between them, the references they share, and the papers that cite both."
      >
        <div className="bridge-form">
          <div>
            <span className="label">From</span>
            <PaperPicker label="From paper" selected={from ? { paper_id: from, title: fromPaper.data?.title } : null} onSelect={(p) => set({ from: p?.paper_id || "" })} placeholder="Search the first paper" />
          </div>
          <div>
            <span className="label">To</span>
            <PaperPicker label="To paper" selected={to ? { paper_id: to, title: toPaper.data?.title } : null} onSelect={(p) => set({ to: p?.paper_id || "" })} placeholder="Search the second paper" />
          </div>
          <button className="btn" type="button" disabled={!from && !to} onClick={() => set({ from: to, to: from })}>Swap</button>
          {same && <p className="problem" role="alert">That is the same paper twice. Choose a different second paper.</p>}
        </div>
      </PageHead>

      {!from || !to ? (
        <div className="message" style={{ paddingLeft: 0 }}>
          <b>Choose {from || to ? "one more paper" : "two papers"}.</b>
          The result appears as soon as both are chosen.
          {!from && !to && a && b && (
            <>
              <br />
              <button className="btn" type="button" onClick={() => set({ from: a.paper_id, to: b.paper_id })}>
                Try the two most cited: {a.title.split(":")[0]} and {b.title.split(":")[0]}
              </button>
            </>
          )}
        </div>
      ) : same ? null : bridge.isLoading ? (
        <Loading label="Following the citations…" />
      ) : bridge.isError ? (
        <ErrorState error={bridge.error} label="Couldn't search for a connection" />
      ) : bridge.data ? (
        <div style={{ marginTop: 36 }}><Result result={bridge.data} /></div>
      ) : null}
    </div>
  );
}

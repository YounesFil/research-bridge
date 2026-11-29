import { useSearchParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { usePaper, useReadingPath, useSearch } from "../api/hooks";
import { PageHead, Section } from "../components/Page.jsx";
import { useUrlState } from "../lib/page";
import PaperPicker from "../components/PaperPicker.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber } from "../lib/fields";

const LENGTHS = [6, 8, 10, 12, 15];
const ROLE = { foundational: "foundation", "builds-on": "builds on these", target: "the paper you chose" };

// One job: turn a paper into an ordered reading list that ends with it.
export default function ReadingPath() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const paperId = get("paper");
  const length = LENGTHS.includes(Number(get("n"))) ? Number(get("n")) : 10;

  const paper = usePaper(paperId || undefined);
  const path = useReadingPath(paperId, length, Boolean(paperId));
  const top = useSearch({ limit: 1 });
  const example = top.data?.items?.[0];

  return (
    <div className="container page">
      <PageHead
        title="Reading path"
        summary="Choose a paper you want to understand. Its references are put in reading order, from the foundational work to the paper itself, using the citations between them."
      >
        <div className="bridge-form" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
          <div>
            <span className="label">The paper to reach</span>
            <PaperPicker label="The paper to reach" selected={paperId ? { paper_id: paperId, title: paper.data?.title } : null} onSelect={(p) => set({ paper: p?.paper_id || "" })} placeholder="Search by title" />
          </div>
          <div>
            <span className="label">Papers in the path</span>
            <span className="seg" role="group" aria-label="Papers in the path">
              {LENGTHS.map((n) => (
                <button key={n} type="button" aria-pressed={n === length} onClick={() => set({ n: n === 10 ? "" : String(n) }, { push: false })}>{n}</button>
              ))}
            </span>
          </div>
        </div>
      </PageHead>

      {!paperId ? (
        <div className="message" style={{ paddingLeft: 0 }}>
          <b>Choose a paper to begin.</b>
          The path appears as soon as you do.
          {example && (
            <>
              <br />
              <button className="btn" type="button" onClick={() => set({ paper: example.paper_id })}>Try it with {example.title}</button>
            </>
          )}
        </div>
      ) : path.isLoading ? (
        <Loading label="Putting the papers in order…" />
      ) : path.isError ? (
        <ErrorState error={path.error} label="Couldn't build a reading path" />
      ) : path.data ? (
        <div className="sections">
          <Section title={`${path.data.steps.length} papers, in order`} aside={path.data.note}>
            <ol className="steps rule-top" style={{ paddingTop: 6 }}>
              {path.data.steps.map((s) => (
                <li key={s.paper_id} className={s.role === "target" ? "step chosen" : "step"} style={{ "--i": s.step - 1 }}>
                  <span className="stop" aria-hidden="true">{s.step}</span>
                  <div>
                    <span className="role">{ROLE[s.role] || "then"}</span>
                    <Link className="what" to={`/paper/${s.paper_id}`}>{s.title || "Untitled paper"}</Link>
                    <span className="meta">{[(s.authors || []).slice(0, 3).join(", "), s.publication_year, `cited by ${formatNumber(s.cited_by_count)}`].filter(Boolean).join(" · ")}</span>
                    {s.reason && s.role !== "target" && <p className="why">{s.reason}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      ) : null}
    </div>
  );
}

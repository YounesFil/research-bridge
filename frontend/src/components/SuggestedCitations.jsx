import { useSuggestedCitations } from "../api/hooks";
import { distinctPapers } from "../lib/page";
import { Ledger, Row, Section } from "./Page.jsx";

// Papers this one does not cite but its neighbours do (Adamic-Adar link prediction).
export default function SuggestedCitations({ paperId, title, limit = 8 }) {
  const suggested = useSuggestedCitations(paperId, limit);
  const items = distinctPapers(suggested.data?.items, { paper_id: paperId, title });
  return (
    <Section title="It might have cited" aside="papers its neighbours cite">
      <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
        {suggested.isLoading ? (
          <li className="state"><span className="hand">Loading…</span></li>
        ) : items.length ? (
          items.map((p, i) => (
            <Row key={p.paper_id} to={`/paper/${p.paper_id}`} no={i + 1} title={p.title || "Untitled paper"} meta={`${p.common_neighbors} shared neighbours`} value={p.publication_year || "–"} />
          ))
        ) : (
          <li className="state"><span>No strong suggestions for this paper.</span></li>
        )}
      </Ledger>
    </Section>
  );
}

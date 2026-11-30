import { useRelatedPapers } from "../api/hooks";
import { distinctPapers } from "../lib/page";
import { Ledger, Row, Section } from "./Page.jsx";

// Why a paper is recommended, in words.
function because(reasons) {
  const out = [];
  if (reasons.direct) out.push("cites or is cited by it");
  if (reasons.co_citation) out.push(`cited alongside it ${reasons.co_citation}×`);
  if (reasons.shared_references) out.push(`${reasons.shared_references} shared references`);
  if (reasons.topic_overlap) out.push(`${reasons.topic_overlap} shared topics`);
  return out.join(", ");
}

// Related by the citation graph: co-citation, shared references, topics, direct links.
export default function RelatedPapers({ paperId, title, limit = 8 }) {
  const related = useRelatedPapers(paperId, limit);
  const items = distinctPapers(related.data?.items, { paper_id: paperId, title });
  return (
    <Section title="Related" aside="by citations and topics">
      <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
        {related.isLoading ? (
          <li className="state"><span className="hand">Loading…</span></li>
        ) : items.length ? (
          items.map((p, i) => (
            <Row key={p.paper_id} to={`/paper/${p.paper_id}`} no={i + 1} title={p.title || "Untitled paper"} meta={because(p.reasons || {})} value={p.publication_year || "–"} />
          ))
        ) : (
          <li className="state"><span>Nothing closely related in this library yet.</span></li>
        )}
      </Ledger>
    </Section>
  );
}

import { useSimilar } from "../api/hooks";
import { distinctPapers } from "../lib/page";
import { Ledger, Row, Section } from "./Page.jsx";

// Related by what the abstracts say (LSA embeddings), regardless of citations.
export default function SimilarPapers({ paperId, title, limit = 8 }) {
  const similar = useSimilar(paperId, limit);
  const items = distinctPapers(similar.data?.items, { paper_id: paperId, title });
  return (
    <Section title="Similar in content" aside="by what the abstracts say">
      <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
        {similar.isLoading ? (
          <li className="state"><span className="hand">Loading…</span></li>
        ) : items.length ? (
          items.map((p, i) => (
            <Row key={p.paper_id} to={`/paper/${p.paper_id}`} no={i + 1} title={p.title || "Untitled paper"} meta={`${Math.round(p.similarity * 100)}% alike`} value={p.publication_year || "–"} />
          ))
        ) : (
          <li className="state"><span>No abstract to compare, or nothing close.</span></li>
        )}
      </Ledger>
    </Section>
  );
}

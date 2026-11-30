import { useParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { useField } from "../api/hooks";
import InkRange from "../components/InkRange.jsx";
import { IndexList, Ledger, PageHead, PaperRows, Section } from "../components/Page.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber } from "../lib/fields";
import { fillYears, peakOf } from "../lib/series";

// One field: its size, its growth, its most cited papers and its largest topics,
// with a way into the full list of each.
export default function Field() {
  const { name } = useParams();
  const field = useField(name);

  if (field.isLoading) return <div className="container page"><Loading label="Loading the field…" /></div>;
  if (field.isError) return <div className="container page"><ErrorState error={field.error} label="Couldn't load this field" /></div>;

  const f = field.data;
  const series = fillYears(f.trend);
  const peak = peakOf(series);
  const papersHref = `/?field=${encodeURIComponent(f.field_name)}`;
  const topicsHref = `/topics?field=${encodeURIComponent(f.field_name)}`;

  return (
    <div className="container page">
      <PageHead
        trail={[{ to: "/topics", label: "Topics" }, { label: "Field" }]}
        title={f.field_name}
        summary={
          <>
            <b>{formatNumber(f.paper_count)}</b> papers in this library, filed under <b>{formatNumber(f.topic_count)}</b> topics
            {peak && <>; the busiest year was <b>{peak.year}</b>, with <b>{formatNumber(peak.value)}</b></>}.
          </>
        }
      >
        <div className="actions">
          <Link className="btn" to={papersHref}>Browse its papers</Link>
          <Link className="btn" to={topicsHref}>Browse its topics</Link>
        </div>
      </PageHead>

      <div className="sections">
        <Section title="Papers per year">
          <InkRange series={series} unit="papers" />
        </Section>

        <div className="body" style={{ marginTop: 0 }}>
          <Section title="Most cited" aside={<Link className="link" to={papersHref}>All {formatNumber(f.paper_count)} papers →</Link>} className="list">
            <Ledger labels={{ title: "Paper", year: "Year", value: "Cited by" }}>
              <PaperRows papers={f.top_papers || []} />
            </Ledger>
          </Section>

          <aside className="margin" aria-label="Its topics">
            <section>
              <h2>Largest topics</h2>
              <IndexList
                label="Largest topics in this field"
                items={(f.top_topics || []).map((t) => ({
                  key: t.topic_id,
                  to: `/topic/${t.topic_id}`,
                  label: t.name,
                  count: formatNumber(t.paper_count),
                  title: `${formatNumber(t.paper_count)} papers`,
                }))}
              />
              <Link className="link more-link" to={topicsHref}>All {formatNumber(f.topic_count)} topics →</Link>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

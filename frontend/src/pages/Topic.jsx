import { useParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { api } from "../api/client";
import { usePaged, useTopic } from "../api/hooks";
import InkRange from "../components/InkRange.jsx";
import { IndexList, Ledger, More, PageHead, PaperRows, Section } from "../components/Page.jsx";
import { plural } from "../lib/page";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber, shortField } from "../lib/fields";
import { fillYears, peakOf } from "../lib/series";

// One topic: how big it is, how it grew, its papers, and the topics it shares papers with.
export default function Topic() {
  const { id } = useParams();
  const topic = useTopic(id);
  const papers = usePaged(["topicPapers", id], (page) => api.topicPapers(id, page));

  if (topic.isLoading) return <div className="container page"><Loading label="Loading the topic…" /></div>;
  if (topic.isError) return <div className="container page"><ErrorState error={topic.error} label="Couldn't load this topic" /></div>;

  const t = topic.data;
  const series = fillYears(t.trend);
  const peak = peakOf(series);
  const related = t.related_topics || [];
  const items = (papers.data?.pages || []).flatMap((page) => page.items);
  const total = papers.data?.pages[0]?.total ?? t.paper_count;

  const summary = (
    <>
      <b>{formatNumber(t.paper_count)}</b> {t.paper_count === 1 ? "paper" : "papers"} in this library
      {series.length > 1 && <>, from <b>{series[0].year}</b> to <b>{series.at(-1).year}</b>; the busiest year was <b>{peak.year}</b>, with <b>{formatNumber(peak.value)}</b></>}.
      {related.length > 0 && (
        <> It shares the most papers with <Link className="link" to={`/topic/${related[0].topic_id}`}>{related[0].name}</Link>
          {related[1] && <> and <Link className="link" to={`/topic/${related[1].topic_id}`}>{related[1].name}</Link></>}.</>
      )}
    </>
  );

  return (
    <div className="container page">
      <PageHead
        trail={[
          { to: "/topics", label: "Topics" },
          t.field_name && { to: `/field/${encodeURIComponent(t.field_name)}`, label: shortField(t.field_name) },
          t.subfield_name && { label: t.subfield_name },
        ].filter(Boolean)}
        title={t.name}
        summary={summary}
      />

      <div className="sections">
        <Section title="Papers per year">
          <InkRange series={series} unit="papers" />
        </Section>

        <div className="body" style={{ marginTop: 0 }}>
          <Section title="Papers" aside={`${plural(total, "paper")}, most cited first`} className="list">
            <Ledger labels={{ title: "Paper", year: "Year", value: "Cited by" }} busy={papers.isFetching && !papers.isFetchingNextPage}>
              {papers.isPending ? <li className="message"><b>Loading papers…</b></li> : <PaperRows papers={items} />}
            </Ledger>
            <More query={papers} shown={items.length} total={total} />
          </Section>

          <aside className="margin" aria-label="Related topics">
            <section>
              <h2>Shares papers with</h2>
              {related.length ? (
                <IndexList
                  label="Topics that share papers with this one"
                  items={related.map((r) => ({
                    key: r.topic_id,
                    to: `/topic/${r.topic_id}`,
                    label: r.name,
                    count: formatNumber(r.co_occurrence),
                    title: `${plural(r.co_occurrence, "paper")} filed under both`,
                  }))}
                />
              ) : (
                <p className="note">No other topic shares its papers.</p>
              )}
              {related.length > 0 && <p className="note" style={{ marginTop: 12 }}>The number is how many papers are filed under both.</p>}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

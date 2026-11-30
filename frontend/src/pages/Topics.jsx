import { useSearchParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { api } from "../api/client";
import { useFields, usePaged } from "../api/hooks";
import { FieldIndex, Find, Ledger, Marked, More, PageHead, Row } from "../components/Page.jsx";
import { plural, useUrlState } from "../lib/page";
import { formatNumber, shortField } from "../lib/fields";

// One job: find a topic. The ledger is every topic, largest first; the margin
// narrows it to a field, exactly as on the Papers page.
export default function Topics() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const q = get("q");
  const field = get("field");

  const fields = useFields(20);
  const topics = usePaged(["topics", q, field], (page) => api.topics({ q: q || undefined, field: field || undefined, ...page }));
  const items = (topics.data?.pages || []).flatMap((page) => page.items);
  const total = topics.data?.pages[0]?.total ?? 0;
  const largest = Math.max(1, ...items.map((t) => t.paper_count));

  let status = "Loading topics…";
  if (topics.isError) status = "Not loaded";
  else if (!topics.isPending) {
    status = `${plural(total, "topic")}${q ? ` for “${q}”` : ""}${field ? ` in ${shortField(field)}` : ""}${total ? " · largest first" : ""}`;
  }

  return (
    <div className="container page">
      <PageHead
        title="Topics"
        summary="The subjects papers are filed under, from the OpenAlex taxonomy. Each topic belongs to a subfield and a field; open one to see how it has grown and what it overlaps with."
      >
        <Find value={q} onChange={(text) => set({ q: text }, { push: false })} placeholder="Search topics, for example graph neural networks" label="Search topics by name" />
      </PageHead>

      <div className="body">
        <div className="list hang">
          <div className="tally">
            <span role="status">{status}</span>
            {(q || field) && <button className="linkish" type="button" onClick={() => setSearchParams(new URLSearchParams())}>Clear filters</button>}
          </div>
          <Ledger labels={{ title: "Topic", value: "Papers" }} variant="no-year" busy={topics.isFetching && !topics.isFetchingNextPage}>
            {topics.isError && !items.length ? (
              <li className="message error">
                <b>Couldn&apos;t load topics.</b>The server did not answer.<br />
                <button className="btn" type="button" onClick={() => topics.refetch()}>Try again</button>
              </li>
            ) : !topics.isPending && !items.length ? (
              <li className="message">
                <b>No topics match.</b>Try a shorter word, or all fields.<br />
                <button className="btn" type="button" onClick={() => setSearchParams(new URLSearchParams())}>Clear filters</button>
              </li>
            ) : (
              items.map((t, i) => (
                <Row
                  key={t.topic_id}
                  to={`/topic/${t.topic_id}`}
                  no={i + 1}
                  title={<Marked text={t.name} query={q} />}
                  meta={t.subfield_name}
                  value={formatNumber(t.paper_count)}
                  w={Math.sqrt(t.paper_count / largest).toFixed(3)}
                  hint={`${plural(t.paper_count, "paper")} in this library`}
                />
              ))
            )}
          </Ledger>
          <More query={topics} shown={items.length} total={total} />
        </div>

        <aside className="margin" aria-label="Browse">
          <section className="by-field">
            <h2>Fields</h2>
            <FieldIndex fields={fields.data} counts={false} value={field} onChange={(f) => set({ field: f })} />
            {field && (
              <Link className="link more-link" to={`/field/${encodeURIComponent(field)}`}>
                About {shortField(field)} →
              </Link>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

import { useSearchParams } from "react-router-dom";

import { api } from "../api/client";
import { usePaged } from "../api/hooks";
import { Find, Ledger, Marked, More, PageHead, Row } from "../components/Page.jsx";
import { plural, useUrlState } from "../lib/page";
import { formatNumber, shortField } from "../lib/fields";

// One job: find a person. Most cited first; the margin says what the two numbers mean.
export default function Authors() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const q = get("q");

  const authors = usePaged(["authors", q], (page) => api.authors({ q: q || undefined, ...page }));
  const items = (authors.data?.pages || []).flatMap((page) => page.items);
  const total = authors.data?.pages[0]?.total ?? 0;
  const most = Math.max(1, ...items.map((a) => a.citation_total || 0));

  let status = "Loading authors…";
  if (authors.isError) status = "Not loaded";
  else if (!authors.isPending) status = `${plural(total, "author")}${q ? ` for “${q}”` : ""}${total ? " · most cited first" : ""}`;

  return (
    <div className="container page">
      <PageHead
        title="Authors"
        summary="Everyone who wrote a paper in this library. Open a name to see their work over the years and who they write with."
      >
        <Find value={q} onChange={(text) => set({ q: text }, { push: false })} placeholder="Search by name, for example Hinton" label="Search authors by name" />
      </PageHead>

      <div className="body">
        <div className="list hang">
          <div className="tally">
            <span role="status">{status}</span>
            {q && <button className="linkish" type="button" onClick={() => set({ q: "" })}>Clear search</button>}
          </div>
          <Ledger labels={{ title: "Author", year: "Papers", value: "Cited by" }} busy={authors.isFetching && !authors.isFetchingNextPage}>
            {authors.isError && !items.length ? (
              <li className="message error">
                <b>Couldn&apos;t load authors.</b>The server did not answer.<br />
                <button className="btn" type="button" onClick={() => authors.refetch()}>Try again</button>
              </li>
            ) : !authors.isPending && !items.length ? (
              <li className="message">
                <b>No one by that name.</b>Try a surname on its own.<br />
                <button className="btn" type="button" onClick={() => set({ q: "" })}>Clear search</button>
              </li>
            ) : (
              items.map((a, i) => (
                <Row
                  key={a.author_id}
                  to={`/author/${a.author_id}`}
                  no={i + 1}
                  title={<Marked text={a.name} query={q} />}
                  meta={(a.fields || []).slice(0, 3).map(shortField).join(" · ")}
                  year={formatNumber(a.paper_count)}
                  yearNote={plural(a.paper_count, "paper")}
                  value={formatNumber(a.citation_total)}
                  w={Math.sqrt((a.citation_total || 0) / most).toFixed(3)}
                  hint={`Cited ${formatNumber(a.citation_total)} times in all`}
                />
              ))
            )}
          </Ledger>
          <More query={authors} shown={items.length} total={total} />
        </div>

        <aside className="margin" aria-label="About these numbers">
          <section>
            <h2>Reading the list</h2>
            <p className="note">Papers counts the papers by this person held in this library.</p>
            <p className="note">Cited by adds up the citations those papers have received anywhere, as OpenAlex counts them, so it can be far larger than the library itself.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

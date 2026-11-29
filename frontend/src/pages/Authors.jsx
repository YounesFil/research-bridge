import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Quote, Search as SearchIcon, Users } from "lucide-react";

import { useAuthors } from "../api/hooks";
import { EmptyState, ErrorState, Loading } from "../components/ui.jsx";
import { fieldColor, formatNumber } from "../lib/fields";

const LIMIT = 24;

function Pager({ page, pages, onPage }) {
  return (
    <div className="row gap-3">
      <button className="btn sm" disabled={page === 0} onClick={() => onPage(page - 1)}>Prev</button>
      <span className="faint" style={{ fontSize: "var(--t-note)" }}>{page + 1} / {pages}</span>
      <button className="btn sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

function AuthorCard({ author }) {
  return (
    <Link to={`/author/${author.author_id}`} className="card hover stack gap-3">
      <div className="row gap-3">
        <div className="avatar">{(author.name || "?").trim().charAt(0).toUpperCase()}</div>
        <h3 className="serif clamp-2 grow" style={{ fontSize: "var(--t-body)" }}>{author.name}</h3>
      </div>
      <div className="row gap-4 wrap" style={{ fontSize: "var(--t-note)" }}>
        <span className="row gap-2 faint"><Users size={13} /> {author.paper_count} papers</span>
        <span className="row gap-2 faint"><Quote size={13} /> {formatNumber(author.citation_total)} citations</span>
      </div>
      {author.fields?.length > 0 && (
        <div className="row gap-2 wrap">
          {author.fields.map((f) => (
            <span key={f} className="badge">
              <span className="dot" style={{ background: fieldColor(f) }} /> {f}
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}

export default function Authors() {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setDq(q);
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const params = useMemo(
    () => ({ q: dq || undefined, limit: LIMIT, offset: page * LIMIT }),
    [dq, page],
  );
  const authors = useAuthors(params);
  const total = authors.data?.total ?? 0;
  const pages = Math.ceil(total / LIMIT);

  return (
    <div className="page">
      <div className="container stack gap-6">
        <div className="stack gap-2">
          <h1>Authors</h1>
          <p className="muted">
            The researchers behind the papers, ranked by citation impact. Open any author to see their
            work and co-authorship network.
          </p>
        </div>

        <div className="card">
          <div style={{ position: "relative" }}>
            <SearchIcon size={18} className="faint" style={{ position: "absolute", left: 13, top: 12 }} />
            <input
              className="input"
              style={{ paddingLeft: 42 }}
              placeholder="Search authors by name, e.g. Hinton, Bengio, LeCun"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {authors.isError ? (
          <ErrorState error={authors.error} />
        ) : authors.isLoading ? (
          <Loading label="Loading authors..." />
        ) : total === 0 ? (
          <EmptyState icon={Users} title="No authors found" hint="Try a different name." />
        ) : (
          <>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="muted" style={{ fontSize: "var(--t-note)" }}>
                {formatNumber(total)} author{total === 1 ? "" : "s"}
              </span>
              {pages > 1 && <Pager page={page} pages={pages} onPage={setPage} />}
            </div>
            <div className="grid grid-3">
              {authors.data.items.map((a) => (
                <AuthorCard key={a.author_id} author={a} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

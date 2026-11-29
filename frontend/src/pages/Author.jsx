import { useNavigate, useParams, Link } from "react-router-dom";
import { ArrowLeft, Network, Users } from "lucide-react";

import {
  useAuthor,
  useAuthorCollaborators,
  useAuthorGraph,
} from "../api/hooks";
import CitationGraph from "../components/CitationGraph.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { fieldColor, formatNumber } from "../lib/fields";
import { openAlexUrl, scholarAuthorUrl } from "../lib/links";

function Stat({ value, label }) {
  return (
    <div className="stack" style={{ minWidth: 92 }}>
      <div className="serif" style={{ fontSize: "var(--t-head)", fontWeight: 600, lineHeight: 1 }}>{value}</div>
      <div className="faint" style={{ fontSize: "var(--t-note)", marginTop: 5 }}>
        {label}
      </div>
    </div>
  );
}

function toGraphData(graph) {
  return {
    nodes: (graph.nodes || []).map((n) => ({
      id: n.id,
      label: n.label,
      cited_by_count: n.citation_total,
      role: n.role,
      is_stub: false,
    })),
    edges: graph.edges || [],
  };
}

function CoauthorGraphCard({ id }) {
  const graph = useAuthorGraph(id, 24);
  const navigate = useNavigate();
  return (
    <div className="card stack gap-3">
      <div className="section-title row gap-2"><Network size={14} /> Co-authorship network</div>
      {graph.isLoading ? (
        <div className="skeleton" style={{ height: 380 }} />
      ) : graph.data && graph.data.nodes.length > 1 ? (
        <>
          <CitationGraph
            data={toGraphData(graph.data)}
            height={400}
            directed={false}
            onNodeTap={(nid) => nid !== id && navigate(`/author/${nid}`)}
          />
          <span className="faint" style={{ fontSize: "var(--t-note)" }}>
            Node size reflects citation impact; thicker links mean more papers written together. Click a
            collaborator to open their profile.
          </span>
        </>
      ) : (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>No co-authors in the dataset.</p>
      )}
    </div>
  );
}

function CollaboratorsCard({ id }) {
  const collabs = useAuthorCollaborators(id, 20);
  const rows = collabs.data || [];
  return (
    <div className="card stack gap-3" style={{ height: "fit-content" }}>
      <div className="section-title row gap-2"><Users size={14} /> Top collaborators</div>
      {collabs.isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="muted" style={{ fontSize: "var(--t-note)" }}>No collaborators found.</p>
      ) : (
        <div className="stack gap-2" style={{ maxHeight: 420, overflowY: "auto" }}>
          {rows.map((c) => (
            <Link
              key={c.author_id}
              to={`/author/${c.author_id}`}
              className="row gap-3 hover"
              style={{ padding: "6px 4px", borderRadius: 8 }}
            >
              <span className="grow clamp-1" style={{ fontSize: "var(--t-note)" }}>{c.name}</span>
              <span className="badge">{c.shared_papers} together</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function orcidHref(orcid) {
  if (!orcid) return null;
  return orcid.startsWith("http") ? orcid : `https://orcid.org/${orcid}`;
}

export default function Author() {
  const { id } = useParams();
  const author = useAuthor(id);

  if (author.isLoading)
    return <div className="page"><div className="container"><Loading /></div></div>;
  if (author.isError)
    return <div className="page"><div className="container"><ErrorState error={author.error} /></div></div>;

  const a = author.data;
  const years = a.first_year ? `${a.first_year}–${a.last_year}` : "-";
  const orcid = orcidHref(a.orcid);

  return (
    <div className="page">
      <div className="container stack gap-5">
        <Link to="/authors" className="row gap-2 faint" style={{ fontSize: "var(--t-note)", width: "fit-content" }}>
          <ArrowLeft size={15} /> All authors
        </Link>

        <div className="card stack gap-4 pad-lg">
          <div className="row gap-4">
            <div className="avatar lg">{(a.name || "?").trim().charAt(0).toUpperCase()}</div>
            <div className="stack gap-2 grow">
              <h1 className="serif" style={{ lineHeight: 1.15 }}>{a.name}</h1>
              <div className="row gap-3 wrap" style={{ fontSize: "var(--t-note)" }}>
                {orcid && (
                  <a href={orcid} target="_blank" rel="noreferrer" className="link-ext">ORCID</a>
                )}
                <a href={scholarAuthorUrl(a.name)} target="_blank" rel="noreferrer" className="link-ext">Google Scholar</a>
                <a href={openAlexUrl(a.author_id)} target="_blank" rel="noreferrer" className="link-ext">OpenAlex</a>
              </div>
            </div>
          </div>
          {a.fields?.length > 0 && (
            <div className="row gap-2 wrap">
              {a.fields.slice(0, 6).map((f) => (
                <Link key={f} to={`/field/${encodeURIComponent(f)}`} className="badge">
                  <span className="dot" style={{ background: fieldColor(f) }} /> {f}
                </Link>
              ))}
            </div>
          )}
          <div className="row gap-6 wrap" style={{ marginTop: 4 }}>
            <Stat value={formatNumber(a.paper_count)} label="Papers" />
            <Stat value={formatNumber(a.citation_total)} label="Citations" />
            <Stat value={a.h_index} label="h-index" />
            <Stat value={formatNumber(a.collaborator_count)} label="Collaborators" />
            <Stat value={years} label="Active" />
          </div>
        </div>

        <CoauthorGraphCard id={id} />

        <div className="split">
          <div className="card stack gap-3">
            <div className="section-title">Most cited papers</div>
            {(a.top_papers || []).length === 0 ? (
              <p className="muted" style={{ fontSize: "var(--t-note)" }}>No papers in the dataset.</p>
            ) : (
              <div className="stack gap-2">
                {a.top_papers.map((p) => (
                  <Link
                    key={p.paper_id}
                    to={`/paper/${p.paper_id}`}
                    className="row gap-3 hover"
                    style={{ padding: "7px 4px", borderRadius: 8 }}
                  >
                    <span className="grow clamp-2 serif" style={{ fontSize: "var(--t-meta)" }}>{p.title || "Untitled"}</span>
                    <span className="badge accent" style={{ whiteSpace: "nowrap" }}>
                      {formatNumber(p.cited_by_count)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <CollaboratorsCard id={id} />
        </div>
      </div>
    </div>
  );
}

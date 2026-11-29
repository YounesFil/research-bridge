import { useState } from "react";
import { useParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import {
  useCitationHistory,
  useCitations,
  useCollectionMutations,
  useCollections,
  useNoteMutations,
  useNotesForPaper,
  usePaper,
  usePaperGraph,
  usePaperLinks,
  useReferences,
} from "../api/hooks";
import CitationGraph from "../components/CitationGraph.jsx";
import InkRange from "../components/InkRange.jsx";
import { Ledger, PageHead, Section, SlimPapers } from "../components/Page.jsx";
import { plural } from "../lib/page";
import RelatedPapers from "../components/RelatedPapers.jsx";
import SimilarPapers from "../components/SimilarPapers.jsx";
import SuggestedCitations from "../components/SuggestedCitations.jsx";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber, shortField } from "../lib/fields";
import { openAlexUrl, scholarPaperUrl, semanticScholarUrl } from "../lib/links";
import { AZURITE, CINNABAR, OCHRE } from "../lib/palette";
import { fillYears } from "../lib/series";

// A venue name as OpenAlex gives it can run to two names joined by " - ".
const shortVenue = (venue) => (venue || "").split(" - ")[0].replace(/\/Proceedings$/, "");

function SaveToCollection({ paperId }) {
  const collections = useCollections();
  const { addPaper, create } = useCollectionMutations();
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(null);
  const [open, setOpen] = useState(false);

  const add = (cid, label) =>
    addPaper.mutate({ cid, pid: paperId }, { onSuccess: () => { setSaved(label); setOpen(false); } });
  const createAndAdd = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate({ name: name.trim() }, { onSuccess: (c) => { add(c.collection_id, c.name); setName(""); } });
  };

  return (
    <details className="dropdown" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary key={saved || ""} className={saved ? "btn primary just-saved" : "btn primary"}>{saved ? `Saved to ${saved}` : "Save to a collection"}</summary>
      <div className="menu" role="menu">
        {(collections.data || []).map((c) => (
          <button key={c.collection_id} className="menu-item" type="button" role="menuitem" onClick={() => add(c.collection_id, c.name)}>
            {c.name} <span className="muted">· {plural(c.paper_count, "paper")}</span>
          </button>
        ))}
        {collections.data?.length === 0 && <p className="muted" style={{ padding: "6px 10px" }}>No collections yet. Name one:</p>}
        <form onSubmit={createAndAdd} className="inline-form" style={{ padding: "4px 6px 6px", marginTop: 4 }}>
          <input aria-label="New collection name" placeholder="New collection" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn sm" type="submit" disabled={!name.trim()}>Create</button>
        </form>
      </div>
    </details>
  );
}

// The reader's own notes, written beside the paper in indigo.
function Notes({ paperId }) {
  const notes = useNotesForPaper(paperId);
  const { create, update, remove } = useNoteMutations(paperId);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState(null);

  const add = (e) => {
    e.preventDefault();
    if (text.trim()) create.mutate({ paper_id: paperId, content: text.trim() }, { onSuccess: () => setText("") });
  };

  return (
    <section className="notes">
      <h2>Your notes</h2>
      <form onSubmit={add}>
        <label className="sr-only" htmlFor="note">A note about this paper</label>
        <textarea id="note" placeholder="Write a note about this paper…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row">
          <button className="btn sm" type="submit" disabled={!text.trim() || create.isPending}>Add note</button>
        </div>
      </form>
      {(notes.data || []).map((n) =>
        editing === n.note_id ? (
          <form key={n.note_id} style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); update.mutate({ id: n.note_id, body: { content: draft } }, { onSuccess: () => setEditing(null) }); }}>
            <textarea aria-label="Edit note" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="row gap-3">
              <button className="btn sm" type="submit" disabled={!draft.trim()}>Save</button>
              <button className="linkish" type="button" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        ) : (
          <div key={n.note_id} className="note">
            {n.content}
            {asking === n.note_id ? (
              <div className="note-tools">
                <span>Delete this note?</span>
                <button className="linkish" type="button" style={{ color: "var(--cinnabar)" }} onClick={() => remove.mutate(n.note_id)}>Delete</button>
                <button className="linkish" type="button" onClick={() => setAsking(null)}>Keep</button>
              </div>
            ) : (
              <div className="note-tools">
                <button className="linkish" type="button" onClick={() => { setEditing(n.note_id); setDraft(n.content); }}>Edit</button>
                <button className="linkish" type="button" onClick={() => setAsking(n.note_id)}>Delete</button>
              </div>
            )}
          </div>
        ),
      )}
    </section>
  );
}

// A list that shows a dozen and opens to all of them.
function Opening({ title, aside, query, empty, total }) {
  const [all, setAll] = useState(false);
  const list = query.data || [];
  const shown = all ? list : list.slice(0, 12);
  return (
    <Section title={title} aside={aside}>
      <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
        {query.isLoading ? <li className="state"><span className="hand">Loading…</span></li>
          : list.length ? <SlimPapers papers={shown} />
          : <li className="state"><span>{empty}</span></li>}
      </Ledger>
      {list.length > 12 && (
        <button className="linkish toggle-all" type="button" onClick={() => setAll(!all)}>
          {all ? "Show the first 12" : list.length < total ? `Show ${list.length} of ${total}` : `Show all ${list.length}`}
        </button>
      )}
    </Section>
  );
}

// One paper: read it, place it among the papers around it, keep notes on it.
export default function Paper() {
  const { id } = useParams();
  const paper = usePaper(id);
  const references = useReferences(id);
  const citing = useCitations(id);
  const links = usePaperLinks(id);
  const history = useCitationHistory(id);
  const graph = usePaperGraph(id, 20);

  if (paper.isLoading) return <div className="container page"><Loading label="Loading the paper…" /></div>;
  if (paper.isError) return <div className="container page"><ErrorState error={paper.error} label="Couldn't load this paper" /></div>;

  const p = paper.data;
  const venue = shortVenue(links.data?.venue);
  const readUrl = links.data?.pdf_url || links.data?.oa_url;
  const citations = fillYears(history.data, "cited_by_count");
  const authors = p.authors_detail || [];

  return (
    <div className="container page">
      <PageHead
        trail={[
          { to: "/", label: "Papers" },
          p.publication_year && { label: String(p.publication_year) },
          venue && { label: venue.length > 64 ? `${venue.slice(0, 63)}…` : venue, title: links.data?.venue },
        ].filter(Boolean)}
        title={p.title || "Untitled paper"}
      >
        {authors.length > 0 && (
          <p className="byline">
            {authors.map((a, i) => (
              <span key={a.author_id}>
                <Link className="link" to={`/author/${a.author_id}`}>{a.name}</Link>
                {i < authors.length - 1 ? ", " : ""}
              </span>
            ))}
          </p>
        )}
      </PageHead>

      <div className="body wide-margin" style={{ marginTop: 28 }}>
        <div className="list">
          {p.abstract ? (
            <p className="abstract" style={{ maxWidth: "68ch", fontSize: "var(--t-body)", lineHeight: 1.62 }}>{p.abstract}</p>
          ) : (
            <p className="muted hand">OpenAlex has no abstract for this paper.</p>
          )}
          <div className="actions">
            <SaveToCollection paperId={p.paper_id} />
            <Link className="btn" to={`/graph?seed=${p.paper_id}`}>Open in the graph</Link>
            <Link className="btn" to={`/bridge?from=${p.paper_id}`}>Bridge to another paper</Link>
            <Link className="btn" to={`/reading-path?paper=${p.paper_id}`}>What to read first</Link>
          </div>
        </div>

        <aside className="margin" aria-label="About this paper">
          <section>
            <h2>At a glance</h2>
            <dl className="facts">
              <div>
                <dt>Cited by</dt>
                <dd>{formatNumber(p.cited_by_count)} <small>worldwide · {formatNumber(p.local_citation_count)} in this library</small></dd>
              </div>
              <div>
                <dt>Cites</dt>
                <dd>{plural(p.reference_count, "paper")} <small>in this library</small></dd>
              </div>
              {p.topics?.length > 0 && (
                <div>
                  <dt>Filed under</dt>
                  <dd>
                    {p.topics.map((t, i) => (
                      <span key={t.topic_id}>
                        <Link className="link" to={`/topic/${t.topic_id}`}>{t.name}</Link>
                        {i < p.topics.length - 1 ? "; " : ""}
                      </span>
                    ))}
                    {p.topics[0]?.field_name && <small>{shortField(p.topics[0].field_name)}</small>}
                  </dd>
                </div>
              )}
              <div>
                <dt>Read it</dt>
                <dd>
                  {readUrl && (
                    <a className="link oa" href={readUrl} target="_blank" rel="noreferrer">
                      {links.data?.is_oa ? "Open access copy" : "Full text"}
                    </a>
                  )}
                  {readUrl && p.doi && " · "}
                  {p.doi && <a className="link" href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer">Publisher (DOI)</a>}
                  {!readUrl && !p.doi && <span className="muted">No link known</span>}
                  <small>
                    Find it on{" "}
                    <a className="link" href={scholarPaperUrl(p.title)} target="_blank" rel="noreferrer">Google Scholar</a>,{" "}
                    <a className="link" href={semanticScholarUrl(p.title)} target="_blank" rel="noreferrer">Semantic Scholar</a>,{" "}
                    <a className="link" href={openAlexUrl(p.paper_id)} target="_blank" rel="noreferrer">OpenAlex</a>
                  </small>
                </dd>
              </div>
            </dl>
          </section>
          <Notes paperId={p.paper_id} />
        </aside>
      </div>

      <div className="sections">
        {citations.length > 1 && (
          <Section title="Citations per year">
            <InkRange series={citations} unit="citations" height={130} />
          </Section>
        )}

        <Section title="Its neighbourhood" aside={<Link className="link" to={`/graph?seed=${p.paper_id}`}>Explore it in the graph →</Link>}>
          {graph.isLoading ? (
            <div className="skeleton" style={{ height: 380 }} />
          ) : graph.data ? (
            <>
              <CitationGraph data={graph.data} height={400} />
              <div className="legend">
                <span><i style={{ "--c": CINNABAR }} />This paper</span>
                <span><i style={{ "--c": AZURITE }} />Papers it cites</span>
                <span><i style={{ "--c": OCHRE }} />Papers that cite it</span>
                <span>A larger dot is more cited</span>
              </div>
            </>
          ) : null}
        </Section>

        <div className="two">
          <Opening title="It cites" aside={`${plural(p.reference_count, "paper")} in this library`} total={p.reference_count} query={references} empty="None of its references are in this library." />
          <Opening title="Cited by" aside={`${plural(p.local_citation_count, "paper")} in this library, most cited first`} total={p.local_citation_count} query={citing} empty="Nothing in this library cites it yet." />
        </div>

        <div className="three">
          <RelatedPapers paperId={p.paper_id} title={p.title} />
          <SimilarPapers paperId={p.paper_id} title={p.title} limit={10} />
          <SuggestedCitations paperId={p.paper_id} title={p.title} />
        </div>
      </div>
    </div>
  );
}

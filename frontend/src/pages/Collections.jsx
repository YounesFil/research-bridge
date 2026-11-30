import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Link from "../components/Link.jsx";

import { useActivity, useCollection, useCollectionMutations, useCollectionRecommendations, useCollections } from "../api/hooks";
import { Ledger, PageHead, Row, Section, SlimPapers } from "../components/Page.jsx";
import { plural, useUrlState } from "../lib/page";
import { ErrorState, Loading } from "../components/ui.jsx";
import { paperMeta } from "../lib/papersQuery";

// One collection: its papers, renaming, duplicating and deleting it, and what to read next.
function Shelf({ id, onDeleted, onCopied }) {
  const detail = useCollection(id);
  const recs = useCollectionRecommendations(id, 8);
  const { update, remove, removePaper, addPaper, copy } = useCollectionMutations();
  const [mode, setMode] = useState(null); // null | "rename" | "copy" | "delete"
  const [name, setName] = useState("");
  const [removed, setRemoved] = useState(null);

  if (detail.isLoading) return <Loading label="Opening the collection…" />;
  if (detail.isError || !detail.data) return <ErrorState error={detail.error} label="Couldn't open this collection" />;
  const c = detail.data;

  const takeOut = (p) => removePaper.mutate({ cid: id, pid: p.paper_id }, { onSuccess: () => setRemoved(p) });
  const putBack = () => addPaper.mutate({ cid: id, pid: removed.paper_id }, { onSuccess: () => setRemoved(null) });
  const rename = (e) => {
    e.preventDefault();
    if (name.trim()) update.mutate({ id, body: { name: name.trim() } }, { onSuccess: () => setMode(null) });
  };
  // copies the list in one transaction on the server (sp_copy_collection)
  const duplicate = (e) => {
    e.preventDefault();
    if (name.trim()) copy.mutate({ id, name: name.trim() }, { onSuccess: (c) => { setMode(null); onCopied(c.collection_id); } });
  };
  // e.g. a name that's already taken comes back as 409 from the UNIQUE key
  const error = mode === "rename" ? update.error : mode === "copy" ? copy.error : null;

  let line;
  if (mode === "rename" || mode === "copy") {
    const pending = mode === "rename" ? update.isPending : copy.isPending;
    line = (
      <form className="inline-form" style={{ marginTop: 0, maxWidth: 520 }} onSubmit={mode === "rename" ? rename : duplicate}>
        <input
          aria-label={mode === "rename" ? "New name for this collection" : "Name for the copy"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <button className="btn sm" type="submit" disabled={!name.trim() || pending}>{mode === "rename" ? "Save" : "Duplicate"}</button>
        <button className="linkish" type="button" onClick={() => setMode(null)}>Cancel</button>
        {error && <span role="alert" style={{ color: "var(--cinnabar)" }}>{error.message}</span>}
      </form>
    );
  } else if (mode === "delete") {
    line = (
      <span className="confirm" role="alert" style={{ padding: 0 }}>
        <span>Delete “{c.name}”? The papers stay in the library; only this list goes.</span>
        <button className="btn sm danger-solid" type="button" disabled={remove.isPending} onClick={() => remove.mutate(id, { onSuccess: onDeleted })}>Delete it</button>
        <button className="linkish" type="button" onClick={() => setMode(null)}>Keep it</button>
      </span>
    );
  } else if (removed) {
    line = <>Took out “{removed.title}”. <button className="linkish" type="button" onClick={putBack}>Put it back</button></>;
  } else {
    line = (
      <span className="row gap-4 wrap">
        <span>{plural(c.papers.length, "paper")}{c.papers.length > 1 ? ", in the order you saved them" : ""}</span>
        <button className="linkish" type="button" onClick={() => { setName(c.name); setMode("rename"); }}>Rename</button>
        <button className="linkish" type="button" onClick={() => { setName(`${c.name} (copy)`); setMode("copy"); }}>Duplicate</button>
        <button className="linkish" type="button" onClick={() => setMode("delete")}>Delete</button>
      </span>
    );
  }

  return (
    <>
      <div className="tally" role="status">{line}</div>
      <Ledger labels={{ title: "Paper", year: "Year", action: " " }} variant="with-action">
        {c.papers.length ? (
          c.papers.map((p, i) => (
            <Row
              key={p.paper_id}
              to={`/paper/${p.paper_id}`}
              no={i + 1}
              title={p.title || "Untitled paper"}
              meta={paperMeta(p)}
              year={p.publication_year}
              action={<button className="remove" type="button" onClick={() => takeOut(p)} aria-label={`Take “${p.title}” out of this collection`}>Take out</button>}
            />
          ))
        ) : (
          <li className="message">
            <b>Nothing saved here yet.</b>Open any paper and choose “Save to a collection”.<br />
            <Link className="btn" to="/">Find papers</Link>
          </li>
        )}
      </Ledger>

      {c.papers.length > 0 && (recs.data?.items?.length || 0) > 0 && (
        <div className="sections">
          <Section title="Read next" aside="papers close to these in the citation network">
            <Ledger labels={{ title: "Paper", value: "Year" }} variant="slim">
              <SlimPapers papers={recs.data.items} />
            </Ledger>
          </Section>
        </div>
      )}
    </>
  );
}

const DID = {
  add_to_collection: "Saved to",
  remove_from_collection: "Took out of",
  note_created: "Wrote a note on",
  note_edited: "Edited a note on",
  note_deleted: "Deleted a note on",
};

// what you did lately, straight from activity_log (filled by triggers in the database)
function RecentActivity() {
  const activity = useActivity(8);
  const rows = activity.data || [];
  if (!rows.length) return null;
  return (
    <section>
      <h2>Recent activity</h2>
      <ul className="index">
        {rows.map((a) => (
          <li key={a.log_id}>
            <Link to={a.paper_id ? `/paper/${a.paper_id}` : "/collections"}>
              <span>
                {DID[a.action] || a.action} {a.collection_name ? `${a.collection_name}: ` : ""}
                {a.paper_title || a.paper_id}
              </span>
              <small>{new Date(a.created_at).toLocaleDateString()}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// One job: keep papers to come back to. The margin lists your collections.
export default function Collections() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [get, set] = useUrlState(searchParams, setSearchParams);
  const collections = useCollections();
  const { create } = useCollectionMutations();
  const [name, setName] = useState("");
  const list = collections.data || [];
  const chosen = Number(get("c")) || null;
  const current = list.find((c) => c.collection_id === chosen) || list[0] || null;

  // With no collection named in the address, open the first one.
  useEffect(() => {
    if (!collections.data) return;
    if (current && current.collection_id !== chosen) set({ c: String(current.collection_id) }, { push: false });
    else if (!current && chosen) set({ c: "" }, { push: false }); // the one named was deleted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collections.data, chosen, current?.collection_id]);

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    create.mutate({ name: name.trim() }, { onSuccess: (c) => { setName(""); set({ c: String(c.collection_id) }); } });
  };

  const newForm = (
    <form className="inline-form" onSubmit={submit}>
      <input aria-label="New collection name" placeholder="Name a new collection" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="btn sm" type="submit" disabled={!name.trim() || create.isPending}>Create</button>
      {create.error && <span role="alert" style={{ color: "var(--cinnabar)" }}>{create.error.message}</span>}
    </form>
  );

  if (collections.isLoading) return <div className="container page"><Loading label="Loading your collections…" /></div>;
  if (collections.isError) return <div className="container page"><ErrorState error={collections.error} label="Couldn't load your collections" /></div>;

  if (!current) {
    return (
      <div className="container page">
        <PageHead title="Collections" summary="Papers you are keeping to come back to. Name a collection, then save papers to it from any paper's own page." />
        <div className="message" style={{ paddingLeft: 0, maxWidth: 560 }}>
          <b>No collections yet.</b>Name your first one:
          {newForm}
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      <PageHead trail={[{ label: "Your collections" }]} title={current.name} summary={current.description || undefined} />
      <div className="body" style={{ marginTop: 28 }}>
        <div className="list">
          <Shelf
            key={current.collection_id}
            id={current.collection_id}
            onDeleted={() => setSearchParams(new URLSearchParams())}
            onCopied={(cid) => set({ c: String(cid) })}
          />
        </div>
        <aside className="margin" aria-label="Your collections">
          <section className="lead">
            <h2>Your collections</h2>
            <ul className="index">
              {list.map((c) => (
                <li key={c.collection_id}>
                  <button type="button" aria-pressed={c.collection_id === current.collection_id} onClick={() => set({ c: String(c.collection_id) })}>
                    <span>{c.name}</span><small>{c.paper_count}</small>
                  </button>
                </li>
              ))}
            </ul>
            {newForm}
          </section>
          <RecentActivity />
        </aside>
      </div>
    </div>
  );
}

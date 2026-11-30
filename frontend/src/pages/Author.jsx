import { useParams } from "react-router-dom";
import Link from "../components/Link.jsx";
import { useInkNavigate } from "../lib/transition";

import { api } from "../api/client";
import { useAuthor, useAuthorCollaborators, useAuthorGraph, useAuthorPapers, usePaged } from "../api/hooks";
import CareerStrip from "../components/CareerStrip.jsx";
import CitationGraph from "../components/CitationGraph.jsx";
import { IndexList, Ledger, More, PageHead, PaperRows, Section } from "../components/Page.jsx";
import { plural } from "../lib/page";
import { ErrorState, Loading } from "../components/ui.jsx";
import { formatNumber, shortField } from "../lib/fields";
import { openAlexUrl, scholarAuthorUrl } from "../lib/links";
import { AZURITE, CINNABAR } from "../lib/palette";

function orcidHref(orcid) {
  if (!orcid) return null;
  return orcid.startsWith("http") ? orcid : `https://orcid.org/${orcid}`;
}

function toGraphData(graph) {
  return {
    nodes: (graph.nodes || []).map((n) => ({ id: n.id, label: n.label, cited_by_count: n.citation_total, role: n.role, is_stub: false })),
    edges: graph.edges || [],
  };
}

// One person: their work over the years, their papers, and who they write with.
export default function Author() {
  const { id } = useParams();
  const navigate = useInkNavigate();
  const author = useAuthor(id);
  const collaborators = useAuthorCollaborators(id, 25);
  const allPapers = useAuthorPapers(id, { limit: 200 });
  const papers = usePaged(["authorPapersPaged", id], (page) => api.authorPapers(id, page));
  const graph = useAuthorGraph(id, 24);

  if (author.isLoading) return <div className="container page"><Loading label="Loading the author…" /></div>;
  if (author.isError) return <div className="container page"><ErrorState error={author.error} label="Couldn't load this author" /></div>;

  const a = author.data;
  const orcid = orcidHref(a.orcid);
  const items = (papers.data?.pages || []).flatMap((page) => page.items);
  const total = papers.data?.pages[0]?.total ?? a.paper_count;
  const partners = collaborators.data || [];
  const closest = partners[0];
  const fields = (a.fields || []).slice(0, 3).map(shortField);

  const summary = (
    <>
      <b>{formatNumber(a.paper_count)}</b> {a.paper_count === 1 ? "paper" : "papers"} in this library
      {a.first_year && (a.first_year === a.last_year ? <>, from <b>{a.first_year}</b></> : <>, from <b>{a.first_year}</b> to <b>{a.last_year}</b></>)}
      , cited <b>{formatNumber(a.citation_total)}</b> times in all; h-index <b>{a.h_index}</b>.
      {a.collaborator_count > 0 && (
        <> Writes with <b>{formatNumber(a.collaborator_count)}</b> others here
          {closest && <>, most often <Link className="link" to={`/author/${closest.author_id}`}>{closest.name}</Link> ({plural(closest.shared_papers, "paper")} together)</>}.</>
      )}
      {fields.length > 0 && <> Works in {fields.join(", ")}.</>}
    </>
  );

  return (
    <div className="container page">
      <PageHead trail={[{ to: "/authors", label: "Authors" }]} title={a.name} summary={summary}>
        <p className="outlinks">
          <span>Elsewhere:</span>
          {orcid && <a className="link" href={orcid} target="_blank" rel="noreferrer">ORCID</a>}
          <a className="link" href={scholarAuthorUrl(a.name)} target="_blank" rel="noreferrer">Google Scholar</a>
          <a className="link" href={openAlexUrl(a.author_id)} target="_blank" rel="noreferrer">OpenAlex</a>
        </p>
      </PageHead>

      <div className="sections">
        {(allPapers.data?.items?.length || 0) > 1 && (
          <Section title="Work over the years">
            <CareerStrip papers={allPapers.data.items} />
          </Section>
        )}

        <div className="body" style={{ marginTop: 0 }}>
          <Section title="Papers" aside={`${plural(total, "paper")}, most cited first`} className="list">
            <Ledger labels={{ title: "Paper", year: "Year", value: "Cited by" }} busy={papers.isFetching && !papers.isFetchingNextPage}>
              {papers.isPending ? <li className="message"><b>Loading papers…</b></li> : <PaperRows papers={items} />}
            </Ledger>
            <More query={papers} shown={items.length} total={total} />
          </Section>

          <aside className="margin" aria-label="Co-authors">
            <section>
              <h2>Writes with</h2>
              {collaborators.isLoading ? (
                <p className="note">Loading…</p>
              ) : partners.length ? (
                <>
                  <IndexList
                    label="Co-authors, most papers together first"
                    items={partners.map((c) => ({
                      key: c.author_id,
                      to: `/author/${c.author_id}`,
                      label: c.name,
                      count: formatNumber(c.shared_papers),
                      title: `${plural(c.shared_papers, "paper")} together`,
                    }))}
                  />
                  <p className="note" style={{ marginTop: 12 }}>The number is papers written together.</p>
                </>
              ) : (
                <p className="note">No co-authors in this library.</p>
              )}
            </section>
          </aside>
        </div>

        {graph.data && graph.data.nodes.length > 1 && (
          <Section title="Co-authorship network" aside="Click a person to open them">
            <CitationGraph
              data={toGraphData(graph.data)}
              height={440}
              directed={false}
              onNodeTap={(nid) => nid !== id && navigate(`/author/${nid}`)}
            />
            <div className="legend">
              <span><i style={{ "--c": CINNABAR }} />{a.name}</span>
              <span><i style={{ "--c": AZURITE }} />Co-authors; a larger dot is more cited, a thicker line more papers together</span>
            </div>
          </Section>
        )}
      </div>
    </div>
  );
}

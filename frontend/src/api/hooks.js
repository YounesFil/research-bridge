// TanStack Query hooks. These give every page caching plus consistent
// loading / error / empty handling for free.
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { buildSeries } from "../lib/landscape";
import { toApiParams, yearsReversed } from "../lib/papersQuery";
import { api } from "./client";

// --- insights ---
export const useStats = () => useQuery({ queryKey: ["stats"], queryFn: api.stats });
export const useFields = (limit = 10) =>
  useQuery({ queryKey: ["fields", limit], queryFn: () => api.fields(limit) });
export const useTrends = () => useQuery({ queryKey: ["trends"], queryFn: api.trends });
export const useInfluential = (limit = 10) =>
  useQuery({ queryKey: ["influential", limit], queryFn: () => api.influential(limit) });
export const useCrossField = (limit = 10) =>
  useQuery({ queryKey: ["crossField", limit], queryFn: () => api.crossField(limit) });

// --- moving between pages ---
// Fetch a detail page's data while the pointer rests on a link to it, so the
// page is ready the moment it is opened and its title can be carried across.
const PREFETCH = {
  paper: (id) => ({ queryKey: ["paper", id], queryFn: () => api.paper(id) }),
  author: (id) => ({ queryKey: ["author", id], queryFn: () => api.author(id) }),
  topic: (id) => ({ queryKey: ["topic", id], queryFn: () => api.topic(id) }),
  field: (name) => ({ queryKey: ["field", name], queryFn: () => api.field(name) }),
};
export function usePrefetch() {
  const qc = useQueryClient();
  return (to) => {
    const m = /^\/(paper|author|topic|field)\/([^/?#]+)$/.exec(typeof to === "string" ? to : "");
    if (m) qc.prefetchQuery({ ...PREFETCH[m[1]](decodeURIComponent(m[2])), staleTime: 60_000 });
  };
}

// --- papers ---
// The Papers page: thirty at a time, more appended on request. While a new
// search is on its way the previous list stays up (the page dims it).
export const usePaperPages = (filters) =>
  useInfiniteQuery({
    queryKey: ["papers", filters],
    queryFn: ({ pageParam }) => api.search(toApiParams(filters, pageParam)),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const shown = pages.reduce((n, page) => n + page.items.length, 0);
      return shown < last.total ? shown : undefined;
    },
    placeholderData: keepPreviousData,
    enabled: !yearsReversed(filters),
  });

// Any list the API pages with { total, items }: more are appended on request,
// and the previous list stays up while a new one loads.
export const usePaged = (key, fetchPage, { pageSize = 30, enabled = true } = {}) =>
  useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => fetchPage({ limit: pageSize, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const shown = pages.reduce((n, page) => n + page.items.length, 0);
      return shown < last.total ? shown : undefined;
    },
    placeholderData: keepPreviousData,
    enabled,
  });

// Papers per year for every field, for the landscape. One request per field,
// three at a time: the API's connection pool holds five and a larger burst
// exhausts it.
export const useLandscapeData = (fields) =>
  useQuery({
    queryKey: ["landscape", (fields || []).map((f) => f.field_name)],
    enabled: Boolean(fields?.length),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const series = [];
      for (let i = 0; i < fields.length; i += 3) {
        const batch = fields.slice(i, i + 3);
        const answers = await Promise.all(batch.map((f) => api.field(f.field_name)));
        series.push(...answers.map((answer, j) => ({ name: batch[j].field_name, trend: answer.trend })));
      }
      return buildSeries(series);
    },
  });

export const useSearch = (params, enabled = true) =>
  useQuery({
    queryKey: ["search", params],
    queryFn: () => api.search(params),
    enabled,
    placeholderData: (prev) => prev,
  });
export const usePaper = (id) =>
  useQuery({ queryKey: ["paper", id], queryFn: () => api.paper(id), enabled: !!id });
export const useReferences = (id) =>
  useQuery({ queryKey: ["refs", id], queryFn: () => api.references(id), enabled: !!id });
export const useCitations = (id) =>
  useQuery({ queryKey: ["cites", id], queryFn: () => api.citations(id), enabled: !!id });
export const usePaperGraph = (id, limitEach = 25) =>
  useQuery({
    queryKey: ["pgraph", id, limitEach],
    queryFn: () => api.paperGraph(id, limitEach),
    enabled: !!id,
  });

// --- bridge ---
export const useBridge = (source, target, maxEdges = 5) =>
  useQuery({
    queryKey: ["bridge", source, target, maxEdges],
    queryFn: () => api.bridge(source, target, maxEdges),
    enabled: !!source && !!target,
  });

// --- collections ---
export const useCollections = () =>
  useQuery({ queryKey: ["collections"], queryFn: api.collections });
export const useCollection = (id) =>
  useQuery({ queryKey: ["collection", id], queryFn: () => api.collection(id), enabled: !!id });

export const useActivity = (limit = 15) =>
  useQuery({ queryKey: ["activity", limit], queryFn: () => api.activity(limit) });

export function useCollectionMutations() {
  const qc = useQueryClient();
  // returned so react-query waits for the refetch before the page's own onSuccess
  // runs (otherwise jumping to a just-created/copied collection finds no such id)
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["collections"] }),
      qc.invalidateQueries({ queryKey: ["collection"] }),
      qc.invalidateQueries({ queryKey: ["activity"] }),
    ]);
  return {
    create: useMutation({ mutationFn: api.createCollection, onSuccess: invalidate }),
    update: useMutation({
      mutationFn: ({ id, body }) => api.updateCollection(id, body),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: api.deleteCollection, onSuccess: invalidate }),
    addPaper: useMutation({
      mutationFn: ({ cid, pid }) => api.addPaper(cid, pid),
      onSuccess: invalidate,
    }),
    removePaper: useMutation({
      mutationFn: ({ cid, pid }) => api.removePaper(cid, pid),
      onSuccess: invalidate,
    }),
    copy: useMutation({
      mutationFn: ({ id, name }) => api.copyCollection(id, { name }),
      onSuccess: invalidate,
    }),
  };
}

// --- notes ---
export const useNotesForPaper = (id) =>
  useQuery({ queryKey: ["notes", id], queryFn: () => api.notesForPaper(id), enabled: !!id });

export function useNoteMutations(paperId) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["notes", paperId] });
    qc.invalidateQueries({ queryKey: ["activity"] });
  };
  return {
    create: useMutation({ mutationFn: api.createNote, onSuccess: invalidate }),
    update: useMutation({
      mutationFn: ({ id, body }) => api.updateNote(id, body),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: api.deleteNote, onSuccess: invalidate }),
  };
}

// --- authors ---
export const useAuthors = (params, enabled = true) =>
  useQuery({
    queryKey: ["authors", params],
    queryFn: () => api.authors(params),
    enabled,
    placeholderData: (prev) => prev,
  });
export const useAuthor = (id) =>
  useQuery({ queryKey: ["author", id], queryFn: () => api.author(id), enabled: !!id });
export const useAuthorPapers = (id, params) =>
  useQuery({
    queryKey: ["authorPapers", id, params],
    queryFn: () => api.authorPapers(id, params),
    enabled: !!id,
    placeholderData: (prev) => prev,
  });
export const useAuthorCollaborators = (id, limit = 25) =>
  useQuery({
    queryKey: ["authorCollabs", id, limit],
    queryFn: () => api.authorCollaborators(id, limit),
    enabled: !!id,
  });
export const useAuthorGraph = (id, limit = 20) =>
  useQuery({
    queryKey: ["authorGraph", id, limit],
    queryFn: () => api.authorGraph(id, limit),
    enabled: !!id,
  });

// --- topics & fields ---
export const useTopics = (params, enabled = true) =>
  useQuery({
    queryKey: ["topics", params],
    queryFn: () => api.topics(params),
    enabled,
    placeholderData: (prev) => prev,
  });
export const useTopic = (id) =>
  useQuery({ queryKey: ["topic", id], queryFn: () => api.topic(id), enabled: !!id });
export const useTopicPapers = (id, params) =>
  useQuery({
    queryKey: ["topicPapers", id, params],
    queryFn: () => api.topicPapers(id, params),
    enabled: !!id,
    placeholderData: (prev) => prev,
  });
export const useField = (name) =>
  useQuery({ queryKey: ["field", name], queryFn: () => api.field(name), enabled: !!name });

// --- recommendations ---
export const useRelatedPapers = (id, limit = 12) =>
  useQuery({
    queryKey: ["related", id, limit],
    queryFn: () => api.relatedPapers(id, limit),
    enabled: !!id,
  });
export const useCollectionRecommendations = (id, limit = 12) =>
  useQuery({
    queryKey: ["collRecs", id, limit],
    queryFn: () => api.collectionRecommendations(id, limit),
    enabled: !!id,
  });
export const useReadingPath = (paperId, maxPapers = 10, enabled = true) =>
  useQuery({
    queryKey: ["readingPath", paperId, maxPapers],
    queryFn: () => api.readingPath(paperId, maxPapers),
    enabled: enabled && !!paperId,
  });

// --- discover (semantic) & graph intelligence ---
export const useSimilar = (id, limit = 10) =>
  useQuery({ queryKey: ["similar", id, limit], queryFn: () => api.similar(id, limit), enabled: !!id });
export const useResearchMap = (params) =>
  useQuery({
    queryKey: ["map", params],
    queryFn: () => api.researchMap(params),
    placeholderData: (prev) => prev,
  });
export const useSuggestedCitations = (id, limit = 10) =>
  useQuery({
    queryKey: ["suggested", id, limit],
    queryFn: () => api.suggestedCitations(id, limit),
    enabled: !!id,
  });
export const usePagerankInfluential = (limit = 20) =>
  useQuery({ queryKey: ["pagerank", limit], queryFn: () => api.pagerankInfluential(limit) });
export const usePaperLinks = (id) =>
  useQuery({ queryKey: ["links", id], queryFn: () => api.paperLinks(id), enabled: !!id });
export const useCitationHistory = (id) =>
  useQuery({ queryKey: ["cithist", id], queryFn: () => api.citationHistory(id), enabled: !!id });

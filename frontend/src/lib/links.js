// Builders for "find it elsewhere" links. These use data we already hold
// (title, id, name), so they work without any extra API calls.

export function scholarPaperUrl(title) {
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(title || "")}`;
}

export function scholarAuthorUrl(name) {
  return `https://scholar.google.com/citations?view_op=search_authors&mauthors=${encodeURIComponent(
    name || "",
  )}`;
}

export function semanticScholarUrl(title) {
  return `https://www.semanticscholar.org/search?q=${encodeURIComponent(title || "")}&sort=relevance`;
}

export function openAlexUrl(id) {
  return `https://openalex.org/${id}`;
}

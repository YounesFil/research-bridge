// Waiting, failure and emptiness are said in words, set on the page itself.

export function Loading({ label = "Loading…" }) {
  return (
    <div className="state" role="status">
      <span className="hand">{label}</span>
    </div>
  );
}

export function ErrorState({ error, label = "Something went wrong" }) {
  return (
    <div className="state error" role="alert">
      <b>{label}</b>
      {error?.message && <span>{error.message}</span>}
    </div>
  );
}

export function EmptyState({ title = "Nothing here yet", hint }) {
  return (
    <div className="state">
      <b>{title}</b>
      {hint && <span>{hint}</span>}
    </div>
  );
}

// Renders loading / error / empty / data states for a TanStack query.
export function QueryState({ query, children, isEmpty, empty, loadingLabel }) {
  if (query.isLoading) return <Loading label={loadingLabel} />;
  if (query.isError) return <ErrorState error={query.error} />;
  const data = query.data;
  if (isEmpty && isEmpty(data)) return empty || <EmptyState />;
  return children(data);
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="row gap-4 wrap" style={{ justifyContent: "space-between", alignItems: "flex-end", marginBottom: 26 }}>
      <div className="stack gap-2">
        <h1>{title}</h1>
        {subtitle && <p className="muted" style={{ maxWidth: "68ch" }}>{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

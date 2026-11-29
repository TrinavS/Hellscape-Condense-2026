"use client";

import type { ReactNode } from "react";
import { TableToolbar } from "./TableToolbar";

export function DataPanel({
  title, subtitle, query, setQuery, filter, setFilter, filters, children, empty = false, onClear, emptyTitle = "No results match these filters", emptyDescription = "Try a different search or status.", action,
}: {
  title: string;
  subtitle: string;
  query: string;
  setQuery: (s: string) => void;
  filter: string;
  setFilter: (s: string) => void;
  filters: string[];
  children: ReactNode;
  empty?: boolean;
  onClear?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  action?: ReactNode;
}) {
  return <section className="panel data-panel">
    <div className="panel-heading">
      <div>
        <div className="panel-title">{title}</div>
        <p>{subtitle}</p>
      </div>
    </div>
    <TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={filters} action={action} />
    <div className="table-scroll">
      {empty ? <div className="empty-state">
        <strong>{emptyTitle}</strong>
        <p>{emptyDescription}</p>
        {onClear && <button className="button-secondary" onClick={onClear}>Clear search and filters</button>}
      </div> : children}
    </div>
    <div className="table-pagination">
      <span>{subtitle}</span>
      <div>
        <button disabled aria-label="Previous page">← Previous</button>
        <button disabled aria-label="Next page">Next →</button>
      </div>
    </div>
  </section>;
}

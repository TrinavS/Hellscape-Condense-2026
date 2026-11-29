"use client";

import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function TableToolbar({
  query, setQuery, filter, setFilter, filters, action, placeholder = "Search by name, ID or route...",
}: {
  query: string;
  setQuery: (s: string) => void;
  filter: string;
  setFilter: (s: string) => void;
  filters: string[];
  action?: ReactNode;
  placeholder?: string;
}) {
  return <div className="table-toolbar">
    <label className="search-box">
      <Icon name="search" size={16} />
      <input aria-label="Search table rows" placeholder={placeholder} value={query} onChange={e => setQuery(e.target.value)} />
    </label>
    <label className="select-wrap">
      <Icon name="filter" size={15} />
      <select aria-label="Filter table by status" value={filter} onChange={e => setFilter(e.target.value)}>
        {filters.map(f => <option key={f}>{f}</option>)}
      </select>
      <Icon name="down" size={14} />
    </label>
    {action}
  </div>;
}

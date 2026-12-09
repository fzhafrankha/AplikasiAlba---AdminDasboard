"use client";

import { useEffect, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { ACCOUNT_ROLES, ACCOUNT_STATUSES, SEARCH_DEBOUNCE_MS } from "./constants";
import { ROLE_LABELS, STATUS_LABELS } from "./labels";
import type { UserFilters } from "./queries";

export type FilterChange = Partial<Record<"role" | "status" | "search" | "page", string | number | undefined>>;

const SELECT_CLASS = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm";

// Filter controls. The URL is the source of truth: selects write to it immediately, the search box
// after SEARCH_DEBOUNCE_MS without typing. Every filter change drops the page.
export function UserFiltersBar({ filters, onChange }: { filters: UserFilters; onChange: (changes: FilterChange) => void }): React.JSX.Element {
  const [text, setText] = useState(filters.search);
  const [seenSearch, setSeenSearch] = useState(filters.search);
  // Terms this box pushed to the URL whose echo (new search params) has not arrived yet.
  const [pending, setPending] = useState<string[]>([]);

  // The URL changed: if it is the echo of our own push, keep what was typed meanwhile; otherwise it
  // came from outside (sidebar link, browser back): follow it, or the debounce below would push the
  // stale text back. Adjusted during render so no stale frame is shown.
  if (seenSearch !== filters.search) {
    setSeenSearch(filters.search);
    const echo = pending.indexOf(filters.search);
    if (echo >= 0) {
      setPending(pending.slice(echo + 1));
    } else {
      setPending([]);
      if (text.trim() !== filters.search) setText(filters.search);
    }
  }

  useEffect(() => {
    const wanted = text.trim();
    if (wanted === filters.search) return;
    const timer = setTimeout(() => {
      setPending((current) => [...current, wanted]);
      onChange({ search: wanted, page: undefined });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, filters.search, onChange]);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:max-w-xs">
        <Label htmlFor="filter-search">Cari nama atau email</Label>
        <Input id="filter-search" type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-role">Role</Label>
        <select id="filter-role" className={SELECT_CLASS} value={filters.role} onChange={(e) => onChange({ role: e.target.value, page: undefined })}>
          <option value="">Semua</option>
          {ACCOUNT_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-status">Status</Label>
        <select id="filter-status" className={SELECT_CLASS} value={filters.status} onChange={(e) => onChange({ status: e.target.value, page: undefined })}>
          <option value="">Semua</option>
          {ACCOUNT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

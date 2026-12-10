"use client";

import * as React from "react";
import type { Customer } from "@/lib/types";

/**
 * Manages lightweight paginated/search-on-demand customer dropdown options
 * without preloading the entire customers table.
 */
export function useCustomerDropdown({ limit = 30 }: { limit?: number } = {}) {
  const [customers, setCustomers] = React.useState<Customer[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const baseCustomersRef = React.useRef<Customer[]>([]);
  const abortRef = React.useRef<AbortController | null>(null);
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const seedCustomers = React.useCallback((list: Customer[]) => {
    baseCustomersRef.current = list;
    setCustomers(list);
  }, []);

  const fetchCustomers = React.useCallback(
    async (query: string, includeId?: number | string | null): Promise<Customer[] | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSearching(true);

      try {
        const params = new URLSearchParams({
          mode: "dropdown",
          limit: String(limit),
        });
        if (query.trim()) params.set("search", query.trim());
        if (includeId && Number(includeId) > 0) params.set("include_id", String(includeId));

        const res = await fetch(`/api/customers?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return null;
        const json = await res.json();
        const data: Customer[] = json.data || [];
        if (!query.trim()) {
          baseCustomersRef.current = data;
        }
        setCustomers(data);
        return data;
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") {
          return null;
        }
        return null;
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [limit]
  );

  const handleSearchChange = React.useCallback(
    (nextQuery: string, includeId?: number | string | null) => {
      setSearchQuery(nextQuery);
      if (debounceRef.current) clearTimeout(debounceRef.current);

      const trimmed = nextQuery.trim();
      if (!trimmed) {
        abortRef.current?.abort();
        setSearching(false);
        if (baseCustomersRef.current.length > 0) {
          setCustomers(baseCustomersRef.current);
        } else {
          fetchCustomers("", includeId);
        }
        return;
      }

      debounceRef.current = setTimeout(() => {
        fetchCustomers(trimmed, includeId);
      }, 250);
    },
    [fetchCustomers]
  );

  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  return {
    customers,
    setCustomers,
    seedCustomers,
    searching,
    searchQuery,
    fetchCustomers,
    handleSearchChange,
  };
}

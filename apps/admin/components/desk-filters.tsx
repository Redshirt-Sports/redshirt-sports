"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import { whenSelected } from "@redshirt-sports/ui/lib/utils";
import { IconLoader2, IconSearch, IconX } from "@tabler/icons-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** "Any" in a select: the param is dropped from the URL. */
const ANY = "any";

export interface DeskFilterSelect {
  /** The search param it sets. */
  param: string;
  label: string;
  /** What "any" reads as: "All sports". */
  anyLabel: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  className?: string;
}

/**
 * Search box and selects for a list driven by the URL. Typing searches after a
 * pause; any change goes back to page 1. The server page reads the params.
 */
export function DeskFilters({
  searchPlaceholder,
  selects,
}: {
  searchPlaceholder: string;
  selects: ReadonlyArray<DeskFilterSelect>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const urlQuery = searchParams.get("q") ?? "";
  const [query, setQuery] = useState(urlQuery);
  // Take the URL's search back when it changes from outside (back, Clear).
  const [lastUrlQuery, setLastUrlQuery] = useState(urlQuery);
  if (lastUrlQuery !== urlQuery) {
    setLastUrlQuery(urlQuery);
    setQuery(urlQuery);
  }

  const navigate = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const next = params.toString();
    startTransition(() => {
      router.replace(next ? `${pathname}?${next}` : pathname, {
        scroll: false,
      });
    });
  };

  // Search after a pause in typing.
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    if (query.trim() === urlQuery.trim()) return;
    const timer = setTimeout(
      () => navigateRef.current({ q: query.trim() || null }),
      300,
    );
    return () => clearTimeout(timer);
  }, [query, urlQuery]);

  const active =
    urlQuery !== "" || selects.some((select) => searchParams.has(select.param));

  return (
    <search className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-72">
        <IconSearch
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          aria-label="Search"
          placeholder={searchPlaceholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") navigate({ q: query.trim() || null });
          }}
          className="ps-8"
        />
      </div>
      {selects.map((select) => {
        const value = searchParams.get(select.param) ?? ANY;
        return (
          <Select
            key={select.param}
            value={value}
            onValueChange={whenSelected((next: string) =>
              navigate({ [select.param]: next === ANY ? null : next }),
            )}
          >
            <SelectTrigger
              aria-label={select.label}
              className={select.className ?? "w-40"}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{select.anyLabel}</SelectItem>
              {select.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      })}
      {active ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQuery("");
            navigate(
              Object.fromEntries(
                ["q", ...selects.map((select) => select.param)].map((key) => [
                  key,
                  null,
                ]),
              ),
            );
          }}
        >
          <IconX aria-hidden="true" />
          Clear
        </Button>
      ) : null}
      {pending ? (
        <IconLoader2
          aria-label="Loading"
          className="text-muted-foreground size-4 animate-spin"
        />
      ) : null}
    </search>
  );
}

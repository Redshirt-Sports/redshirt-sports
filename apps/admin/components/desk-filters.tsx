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
import { debounce, parseAsString, useQueryStates } from "nuqs";
import { useTransition } from "react";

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
  const [pending, startTransition] = useTransition();
  // nuqs holds what was typed until it reaches the URL, so results loading
  // never overwrite the box. `shallow: false` re-runs the server page.
  const [values, setValues] = useQueryStates(
    Object.fromEntries(
      ["q", "page", ...selects.map((select) => select.param)].map((key) => [
        key,
        parseAsString,
      ]),
    ),
    { shallow: false, startTransition },
  );
  const query = values.q ?? "";

  const active =
    query !== "" || selects.some((select) => values[select.param] !== null);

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
          onChange={(event) => {
            const next = event.target.value;
            setValues(
              { q: next || null, page: null },
              // Emptying the box shows everyone again without the pause.
              { limitUrlUpdates: next ? debounce(300) : undefined },
            );
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter")
              setValues({ q: query || null, page: null });
          }}
          className="ps-8"
        />
      </div>
      {selects.map((select) => {
        const value = values[select.param] ?? ANY;
        return (
          <Select
            key={select.param}
            value={value}
            onValueChange={whenSelected((next: string) =>
              setValues({
                [select.param]: next === ANY ? null : next,
                page: null,
              }),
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
          // Every key to null, which also cancels a search still waiting.
          onClick={() => setValues(null)}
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

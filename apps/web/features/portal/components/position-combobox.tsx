"use client";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxSearch,
  ComboboxSeparator,
  ComboboxTrigger,
} from "@redshirt-sports/ui/components/combobox";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { ChevronsUpDown } from "lucide-react";
import { Fragment, useRef, useState } from "react";

import type { PositionGroup } from "@/features/portal/components/wire-format";

/** Codes the trigger names before counting the rest: "QB, RB, FB +3". */
const NAMED = 3;

/**
 * Several positions at once, in one line like the school picker: the trigger
 * sums up the picks, and the popup holds the search, the groups, and Clear.
 * Each pick also shows as a removable chip above the list.
 */
export function PositionCombobox({
  groups,
  value,
  onChange,
  className,
}: {
  groups: PositionGroup[];
  value: string[];
  onChange: (value: string[]) => void;
  className?: string;
}) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  // As in the school picker: no keyboard over the list on a tablet.
  const [touch, setTouch] = useState(false);
  // In the list's order, not the URL's, so QB comes before CB.
  const picked = groups
    .flatMap((group) => group.positions.map((position) => position.code))
    .filter((code) => value.includes(code));
  const summary = picked.length
    ? picked.slice(0, NAMED).join(", ") +
      (picked.length > NAMED ? ` +${picked.length - NAMED}` : "")
    : "All positions";

  return (
    <Combobox
      multiple
      autoHighlight
      value={value}
      onValueChange={(next: string[]) => onChange(next.filter(Boolean))}
      query={query}
      onQueryChange={setQuery}
      onOpenChange={(open) => {
        if (!open) return;
        setQuery("");
        setTouch(window.matchMedia("(pointer: coarse)").matches);
      }}
      onOpenChangeComplete={(open) => {
        // With picks already made, opening doesn't focus the search by itself.
        if (open && !touch) search.current?.focus();
        if (!open) button?.focus();
      }}
    >
      <ComboboxTrigger
        ref={setButton}
        aria-label={`Positions: ${summary}`}
        className={cn("font-normal", className)}
      >
        <span className="truncate">{summary}</span>
        <ChevronsUpDown className="opacity-50" aria-hidden />
      </ComboboxTrigger>
      <ComboboxContent anchor={button} className="w-64">
        <ComboboxSearch
          ref={search}
          // Backspace in an empty search removes the last pick, meant for
          // chips in the field. There are none here, so it would remove a
          // pick out of sight.
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !event.currentTarget.value) {
              event.preventDefault();
            }
          }}
          aria-label="Find a position"
          placeholder="Find a position"
        />
        <ComboboxEmpty>No position found.</ComboboxEmpty>
        <ComboboxList className="max-h-72">
          {groups.map((group, index) => (
            <Fragment key={group.label ?? "other"}>
              {index > 0 ? <ComboboxSeparator /> : null}
              <ComboboxGroup>
                {group.label ? (
                  <ComboboxGroupLabel>{group.label}</ComboboxGroupLabel>
                ) : null}
                {group.positions.map((position) => (
                  <ComboboxItem
                    key={position.code}
                    value={position.code}
                    label={position.code}
                    keywords={[position.label]}
                  >
                    <span className="w-10 font-semibold">{position.code}</span>
                    <span className="text-muted-foreground">
                      {position.label}
                    </span>
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            </Fragment>
          ))}
        </ComboboxList>
        {value.length ? (
          <div className="flex shrink-0 items-center justify-between border-t px-3 py-2 text-xs">
            <span className="text-muted-foreground">
              {value.length} selected
            </span>
            <button
              type="button"
              aria-label="Clear positions"
              className="text-primary font-medium hover:underline"
              onClick={() => onChange([])}
            >
              Clear
            </button>
          </div>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
}

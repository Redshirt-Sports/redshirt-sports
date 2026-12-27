"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@redshirt-sports/ui/components/drawer";
import { Input } from "@redshirt-sports/ui/components/input";
import { cn } from "@redshirt-sports/ui/lib/utils";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Search,
} from "lucide-react";
import { type ReactNode, useId, useState } from "react";

export interface FilterChoice {
  value: string;
  label: string;
  /** Beside a chip's label: a status's count. In a grid, the code's name. */
  hint?: string;
  /** Sits under the choice above it: FCS under NCAA DI. */
  nested?: boolean;
  icon?: ReactNode;
  /** In a grid, the heading it sits under: "Offense". */
  group?: string | null;
  /** In a grid, a number under the label: how many players. */
  count?: string;
}

/** A filter with too many choices for chips: a row that opens its own list. */
export interface ListFilterField {
  key: string;
  label: string;
  /** "All schools": the choice that clears it. */
  allLabel: string;
  /** The picks: at most one unless `multiple`. */
  value: string[];
  /** The picks' name in the drawer's row: a single pick's, when its choice may not have loaded yet, or a summary of several. */
  valueLabel?: string;
  choices: FilterChoice[];
  onChange: (value: string[]) => void;
  /** Several picks, toggled in a compact grid that stays open. */
  multiple?: boolean;
  /** Under the grid: where its numbers come from. */
  note?: ReactNode;
  state?: "loading" | "error";
  /** Called when the list opens, and to try again after an error. */
  onOpen?: () => void;
}

/** Lists longer than this get a search box. */
const SEARCH_FROM = 10;

/** A short filter with every choice showing. Tapping the pick again clears it. */
export function FilterChips({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: FilterChoice[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-labelledby={id} className="min-w-0">
      <div id={id} className="mb-2 text-sm font-medium">
        {label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((choice) => {
          const picked = choice.value === value;
          return (
            <button
              key={choice.value}
              type="button"
              aria-pressed={picked}
              onClick={() => onChange(picked ? "" : choice.value)}
              className={cn(
                "focus-visible:ring-ring/50 inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm outline-none focus-visible:ring-[3px] lg:h-8 lg:px-2.5 lg:text-xs",
                picked
                  ? "border-primary/50 bg-accent text-accent-foreground font-semibold"
                  : "hover:bg-accent/50",
              )}
            >
              {choice.label}
              {choice.hint ? (
                <span className="text-muted-foreground tabular font-normal">
                  {choice.hint}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Runs of choices under the same heading, in order. */
function sections(choices: FilterChoice[]) {
  const runs: Array<[string | null, FilterChoice[]]> = [];
  for (const choice of choices) {
    const group = choice.group ?? null;
    const last = runs.at(-1);
    if (last && last[0] === group) last[1].push(choice);
    else runs.push([group, [choice]]);
  }
  return runs;
}

/** A short code for each choice, several picked at once: positions. */
function ChoiceGrid({
  field,
  onDone,
}: {
  field: ListFilterField;
  onDone: () => void;
}) {
  const toggle = (value: string) =>
    field.onChange(
      field.value.includes(value)
        ? field.value.filter((item) => item !== value)
        : [...field.value, value],
    );
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
        {sections(field.choices).map(([group, choices]) => (
          <section key={group ?? "other"} className="pb-3">
            {group ? (
              <h3 className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                {group}
              </h3>
            ) : null}
            <div
              className={cn(
                "grid gap-1.5",
                // A count under the name needs the room: "1,325" fits a quarter.
                choices.some((choice) => choice.count)
                  ? "grid-cols-4"
                  : "grid-cols-5",
              )}
            >
              {choices.map((choice) => {
                const picked = field.value.includes(choice.value);
                // Starts with what's shown, so saying "WR" still finds it.
                const spoken = choice.hint?.startsWith(choice.label)
                  ? choice.hint
                  : choice.hint && `${choice.label}, ${choice.hint}`;
                return (
                  <button
                    key={choice.value}
                    type="button"
                    aria-pressed={picked}
                    aria-label={spoken}
                    title={choice.hint}
                    onClick={() => toggle(choice.value)}
                    className={cn(
                      "focus-visible:ring-ring/50 flex min-w-0 flex-col items-center justify-center rounded-md border text-sm outline-none focus-visible:ring-[3px]",
                      choice.count ? "h-12" : "h-10",
                      picked
                        ? "border-primary/50 bg-accent text-accent-foreground font-semibold"
                        : "hover:bg-accent/50",
                    )}
                  >
                    {choice.label}
                    {choice.count ? (
                      <span className="text-muted-foreground tabular max-w-full truncate px-1 text-[11px] leading-tight font-normal">
                        {choice.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {field.note ? (
          <div className="text-muted-foreground grid gap-1 text-xs">
            {field.note}
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {field.value.length ? (
          <Button
            variant="outline"
            className="h-11"
            aria-label={`Clear ${field.label.toLowerCase()}`}
            onClick={() => field.onChange([])}
          >
            Clear
          </Button>
        ) : null}
        <Button className="h-11 flex-1" onClick={onDone}>
          Done
        </Button>
      </div>
    </>
  );
}

/** One filter's choices, filling the drawer. */
function ChoiceList({
  field,
  onPick,
}: {
  field: ListFilterField;
  onPick: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const found = needle
    ? field.choices.filter((choice) =>
        choice.label.toLowerCase().includes(needle),
      )
    : field.choices;
  const shown: FilterChoice[] = needle
    ? found
    : [{ value: "", label: field.allLabel }, ...found];

  return (
    <>
      {field.state || field.choices.length > SEARCH_FROM ? (
        <div className="relative mx-4 mb-2 shrink-0">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden
          />
          {/* Not focused on open: that would raise the keyboard over the list. */}
          <Input
            type="search"
            aria-label={`Find a ${field.label.toLowerCase()}`}
            placeholder={`Find a ${field.label.toLowerCase()}`}
            className="h-10 pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-6">
        {shown.map((choice) => {
          const picked = choice.value
            ? field.value.includes(choice.value)
            : !field.value.length;
          return (
            <button
              key={choice.value}
              type="button"
              aria-pressed={picked}
              onClick={() => onPick(choice.value)}
              className={cn(
                "focus-visible:bg-accent/50 flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-base outline-none",
                choice.nested && "pl-7",
                picked && "text-primary font-semibold",
              )}
            >
              {choice.icon}
              <span className="min-w-0 truncate">{choice.label}</span>
              {picked ? (
                <Check className="ml-auto size-4 shrink-0" aria-hidden />
              ) : null}
            </button>
          );
        })}
        {field.state === "loading" ? (
          <p className="text-muted-foreground px-2 py-3 text-sm" role="status">
            Loading…
          </p>
        ) : field.state === "error" ? (
          <div className="flex items-center gap-3 px-2 py-3 text-sm">
            <p role="alert">Couldn't load this list.</p>
            <Button variant="outline" size="sm" onClick={field.onOpen}>
              Try again
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="text-muted-foreground px-2 py-3 text-sm" role="status">
            No {field.label.toLowerCase()} found.
          </p>
        ) : null}
      </div>
    </>
  );
}

/**
 * Every filter in one drawer, for screens too narrow for the sidebar. A long
 * list opens in place of the filters, never as a popup over them: a second
 * sheet over this one failed to open on iPhones.
 */
export function FilterDrawer({
  active,
  total,
  fields,
  children,
  onClear,
  className,
}: {
  /** How many filters are on. */
  active: number;
  /** Players matching them. */
  total: number;
  fields: ListFilterField[];
  /** The short filters, under the rows. */
  children: ReactNode;
  onClear: () => void;
  className?: string;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  // The row a list was opened from, which takes focus back when it closes.
  const [lastKey, setLastKey] = useState<string | null>(null);
  const field = fields.find((item) => item.key === openKey);
  const players = `${total.toLocaleString("en-US")} ${total === 1 ? "player" : "players"}`;

  return (
    <Drawer
      onOpenChange={(open) => {
        if (!open) return;
        setOpenKey(null);
        setLastKey(null);
      }}
    >
      <DrawerTrigger
        render={<Button variant="outline" className={cn("h-9", className)} />}
      >
        <ListFilter className="size-4" aria-hidden />
        Filters{active ? ` · ${active}` : ""}
      </DrawerTrigger>
      {/* One height for every view, and never taller than the room above the
          keyboard, so opening a list doesn't resize the drawer. */}
      <DrawerContent
        showCloseButton
        className="gap-0 data-[side=bottom]:h-[min(85dvh,var(--available-height,85dvh))] data-[side=bottom]:max-h-none"
      >
        <div className="flex h-12 shrink-0 items-center gap-1 px-4">
          {field ? (
            <Button
              key={field.key}
              autoFocus
              variant="ghost"
              size="icon"
              aria-label="Back to filters"
              className="-ml-2"
              onClick={() => setOpenKey(null)}
            >
              <ChevronLeft className="size-5" aria-hidden />
            </Button>
          ) : null}
          <DrawerTitle>{field?.label ?? "Filters"}</DrawerTitle>
          <DrawerDescription className="sr-only" aria-live="polite">
            {players} match
          </DrawerDescription>
        </div>
        {field?.multiple ? (
          <ChoiceGrid
            key={field.key}
            field={field}
            onDone={() => setOpenKey(null)}
          />
        ) : field ? (
          <ChoiceList
            key={field.key}
            field={field}
            onPick={(value) => {
              field.onChange(value ? [value] : []);
              setOpenKey(null);
            }}
          />
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
              <div className="divide-y border-y">
                {fields.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    // biome-ignore lint/a11y/noAutofocus: back from this row's list, focus returns to it
                    autoFocus={item.key === lastKey}
                    onClick={() => {
                      setOpenKey(item.key);
                      setLastKey(item.key);
                      item.onOpen?.();
                    }}
                    className="focus-visible:bg-accent/50 flex min-h-12 w-full items-center gap-3 text-left outline-none"
                  >
                    <span className="text-sm font-medium">{item.label}</span>
                    <span
                      className={cn(
                        "ml-auto min-w-0 truncate text-sm",
                        item.value.length
                          ? "text-primary font-semibold"
                          : "text-muted-foreground",
                      )}
                    >
                      {!item.value.length
                        ? item.allLabel
                        : item.multiple
                          ? (item.valueLabel ?? item.value.join(", "))
                          : (item.valueLabel ?? item.value[0])}
                    </span>
                    <ChevronRight
                      className="text-muted-foreground size-4 shrink-0"
                      aria-hidden
                    />
                  </button>
                ))}
              </div>
              <div className="grid gap-5 pt-5">{children}</div>
            </div>
            <div className="flex shrink-0 gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {active ? (
                <Button
                  variant="outline"
                  className="h-11"
                  aria-label="Clear filters"
                  onClick={onClear}
                >
                  Clear
                </Button>
              ) : null}
              <DrawerClose render={<Button className="h-11 flex-1" />}>
                Show {players}
              </DrawerClose>
            </div>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
}

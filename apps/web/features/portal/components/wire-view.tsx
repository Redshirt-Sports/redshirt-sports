"use client";

import {
  PLAYER_CLASSES,
  POSITIONS_BY_SPORT,
  type PortalWireData,
  type PortalWirePage,
  type PublishedWireRow,
  playerPath,
} from "@redshirt-sports/db/portal";
import { Button } from "@redshirt-sports/ui/components/button";
import { Checkbox } from "@redshirt-sports/ui/components/checkbox";
import { Input } from "@redshirt-sports/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import { cn, whenSelected } from "@redshirt-sports/ui/lib/utils";
import { GraduationCap, Info, Search, X } from "lucide-react";
import Link from "next/link";
import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  EligibilityInfo,
  EligibilitySelect,
} from "@/features/portal/components/eligibility-select";
import {
  FilterChips,
  FilterDrawer,
  type ListFilterField,
} from "@/features/portal/components/filter-panel";
import {
  ClassChip,
  GradCap,
  PathArrow,
  SchoolTile,
} from "@/features/portal/components/marks";
import { PositionCombobox } from "@/features/portal/components/position-combobox";
import { SchoolCombobox } from "@/features/portal/components/school-combobox";
import {
  activeFilterCount,
  appendWirePage,
  chainCaption,
  ELIGIBILITY_NOTE,
  EMPTY_FILTERS,
  eligibilityChoices,
  eligibilitySummary,
  filtersFromSearch,
  filtersToSearch,
  formatClass,
  formatSize,
  formatWireDate,
  groupWirePlayers,
  levelOptions,
  playerName,
  playerOrigin,
  positionGroups,
  schoolOptionsAt,
  schoolView,
  share,
  statusTabs,
  TRACKER_COPY,
  type TrackerKind,
  WIRE_SORTS,
  WIRE_STATUS_CLASSES,
  type WireCounts,
  type WireFilters,
  type WirePlayer,
  type WireSchoolOption,
  type WireSchoolView,
  yearsLeft,
} from "@/features/portal/components/wire-format";
import type { WireScopeProps } from "@/features/portal/components/wire-scope";
import { TeamMark } from "@/features/rankings/components/team-mark";

const ANY = "__any";

/** How long typing in the search box pauses before the list asks the server. */
const SEARCH_DELAY_MS = 300;

/**
 * One grid for the header and every row, so labels and cells line up. It
 * follows the list's own width: a card under 40rem (phones), a row from
 * 40rem on.
 */
const PORTAL_GRID = cn(
  "grid items-center gap-3",
  "grid-cols-[minmax(0,1fr)_auto] [grid-template-areas:'player_status'_'chain_chain']",
  "@min-[40rem]/portal:gap-x-4 @min-[40rem]/portal:gap-y-0",
  // Spare width is shared, so Pos, Status, and the school path spread across
  // the row instead of piling up at its right edge.
  "@min-[40rem]/portal:grid-cols-[minmax(0,2fr)_minmax(3rem,0.5fr)_minmax(7.5rem,1fr)_minmax(9.5rem,1fr)] @min-[40rem]/portal:[grid-template-areas:'player_pos_status_chain']",
  "@min-[56rem]/portal:grid-cols-[minmax(14rem,2fr)_minmax(4rem,0.75fr)_minmax(8.5rem,1fr)_minmax(10rem,1fr)]",
);

const trigger = (active: boolean) =>
  cn("h-9 shadow-xs", active && "border-primary/50 bg-accent/40 font-semibold");

const headLabel =
  "text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase";

// ---------- Rows ----------

/** What the marks on each row mean. A recruit's row has no grad cap and no school they're leaving. */
function Legend({ kind }: { kind: TrackerKind }) {
  const tile =
    "flex size-5 items-center justify-center rounded border bg-white text-[9px] font-bold text-neutral-500";
  return (
    <ul
      className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]"
      aria-label="Legend"
    >
      {kind === "transfer" ? (
        <>
          <li className="flex items-center gap-1.5">
            <GraduationCap className="size-3.5" aria-hidden />
            Grad transfer
          </li>
          <li className="flex items-center gap-1.5">
            <span className={cn(tile, "opacity-50")} aria-hidden />
            <PathArrow />
            <span className={tile} aria-hidden />
            Last school faded, new school full
          </li>
        </>
      ) : null}
      <li className="flex items-center gap-1.5">
        <span
          className="border-muted-foreground/40 text-muted-foreground flex size-5 items-center justify-center rounded border border-dashed text-[10px] font-bold"
          aria-hidden
        >
          ?
        </span>
        {kind === "high_school" ? "Uncommitted" : "Undecided"}
      </li>
    </ul>
  );
}

/**
 * One player. Safari's Reader rebuilds the list from this markup, so a row
 * says everything in text and wraps it in `header` and `p`: Reader throws away
 * a `div` that is mostly a link, which is what a player's name is. It also
 * skips a list whose rows average under four lines of the first row's own line
 * height, hence `leading-4` here and `leading-normal` back on the date. The
 * `{" "}`s keep facts that a flex gap separates from running together in it.
 */
function PlayerRow({
  data,
  player,
  kind,
}: {
  data: PortalWireData;
  player: WirePlayer;
  kind: TrackerKind;
}) {
  const row: PublishedWireRow = player.latest;
  const recruit = kind === "high_school";
  const withdrew = row.status === "withdrawn";
  const from = schoolView(data, row.origin);
  const to = schoolView(data, row.destination);
  const caption = chainCaption(row);
  const origin = playerOrigin(row);
  const size = formatSize(row);
  const playerClass = formatClass(row.classAtEntry);
  // Schools before the one they're leaving, oldest first.
  const earlier = (row.path ?? [])
    .map((stop) => schoolView(data, stop))
    .filter((view): view is WireSchoolView => view !== null);
  const path = recruit
    ? to && !withdrew
      ? `Committed to ${to.name}`
      : "Uncommitted"
    : `School path: ${[
        ...earlier.map((view) => view.name),
        ...(withdrew
          ? [`returning to ${from?.name ?? "their school"}`]
          : [from?.name ?? "unknown", to?.name ?? "undecided"]),
      ].join(" to ")}`;

  return (
    <li
      className={cn(
        PORTAL_GRID,
        "bg-card hover:bg-muted/40 rounded-xl border px-4 py-3 leading-4 shadow-xs transition-colors",
        caption && "pb-6",
      )}
    >
      {/* The outer rows share any spare height, so the text centers on the avatar. */}
      <header className="grid min-w-0 grid-cols-[auto_minmax(0,max-content)_1fr] grid-rows-[1fr_auto_auto_auto_1fr] [grid-area:player]">
        <img
          src="/images/player-avatar.svg"
          alt=""
          width={40}
          height={40}
          className="row-span-full mr-3 size-10 self-center rounded-full"
        />
        <p className="col-start-2 row-start-2 flex min-w-0 items-center">
          <Link
            href={playerPath({ id: row.playerId, slug: row.slug })}
            className="font-display text-primary truncate text-lg leading-tight font-bold hover:underline"
            prefetch={false}
          >
            {playerName(row)}
          </Link>
        </p>
        {/* Beside the `p`: its tooltip is a `div`, which a `p` can't hold. */}
        {row.isGradTransfer ? (
          <div className="col-start-3 row-start-2 ml-1.5 flex items-center">
            <GradCap />
          </div>
        ) : null}
        {origin ? (
          <p className="text-muted-foreground col-span-2 col-start-2 row-start-3 truncate text-sm">
            {origin}
          </p>
        ) : null}
        {row.position ||
        size ||
        playerClass ||
        row.eligibilityYears !== undefined ? (
          <p className="col-span-2 col-start-2 row-start-4 mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm">
            {row.position ? (
              <b className="font-semibold @min-[40rem]/portal:hidden">
                {row.position}
              </b>
            ) : null}{" "}
            {size ? <span className="tabular">{size}</span> : null}{" "}
            {playerClass ? <ClassChip code={playerClass} /> : null}{" "}
            {row.eligibilityYears === undefined ? null : (
              <span className="text-muted-foreground">
                {yearsLeft(row.eligibilityYears)}
              </span>
            )}
          </p>
        ) : null}
      </header>

      <p className="font-display hidden text-base font-bold [grid-area:pos] @min-[40rem]/portal:block">
        {row.position ?? "—"}
      </p>

      <p className="grid justify-items-end gap-1 [grid-area:status] @min-[40rem]/portal:justify-items-start">
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-md border px-2 text-xs font-semibold",
            WIRE_STATUS_CLASSES[row.status],
          )}
        >
          {TRACKER_COPY[kind].statusLabels[row.status]}
        </span>{" "}
        {/* Enrolling has no reported day: its stored time only orders it. */}
        {row.type === "enrolled" ? null : (
          <span className="text-muted-foreground tabular text-[11px] leading-normal">
            <span className="@min-[40rem]/portal:hidden">
              {formatWireDate(row.occurredAt, true)}
            </span>
            <span className="hidden @min-[40rem]/portal:inline">
              {formatWireDate(row.occurredAt)}
            </span>
          </span>
        )}
      </p>

      <div className="min-w-0 [grid-area:chain]">
        <p className="sr-only">{path}</p>
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-2"
          aria-hidden
        >
          {earlier.map((view, index) => (
            // A player can be at one school twice, so the index keeps keys unique.
            <Fragment key={`${view.key}-${index}`}>
              <SchoolTile view={view} faded />
              <PathArrow />
            </Fragment>
          ))}
          {recruit ? (
            // A recruit leaves a high school, not a college: just where they're headed.
            <SchoolTile view={withdrew ? null : to} caption={caption} />
          ) : withdrew ? (
            <SchoolTile view={from} caption={caption} />
          ) : (
            <>
              <SchoolTile view={from} faded />
              <PathArrow />
              <SchoolTile view={to} caption={caption} />
            </>
          )}
        </div>
      </div>
    </li>
  );
}

// ---------- Filters ----------

/** A sidebar picker under its name. The picker names itself to screen readers. */
function SidebarField({
  label,
  info,
  children,
}: {
  label: string;
  /** Beside the name: a tip of its own, which screen readers do reach. */
  info?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-1">
        <span className="text-sm font-medium" aria-hidden>
          {label}
        </span>
        {info}
      </div>
      {children}
    </div>
  );
}

/** In both the sidebar and the drawer, so each copy makes its own id. */
function GradToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm"
    >
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
      />
      Grad transfers only
    </label>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string; nested?: boolean }>;
  className?: string;
}) {
  return (
    <Select
      value={value || ANY}
      onValueChange={whenSelected((next: string) =>
        onChange(next === ANY ? "" : next),
      )}
    >
      <SelectTrigger
        aria-label={label}
        className={cn(trigger(Boolean(value)), className)}
      >
        {/* Rendered on the server too, so the trigger isn't blank before hydration. */}
        <SelectValue>
          {options.find((option) => option.value === value)?.label ??
            `All ${label.toLowerCase()}`}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>All {label.toLowerCase()}</SelectItem>
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className={option.nested ? "pl-6" : undefined}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One number on the scoreboard. */
function Tally({
  label,
  value,
  note,
  dot,
}: {
  label: string;
  value: number;
  note?: string;
  /** Matches this figure's slice of the bar, and its status pill. */
  dot?: string;
}) {
  return (
    <div className="flex flex-col gap-1 py-1 pr-4 sm:px-6 sm:first:pl-0">
      <dt className={cn(headLabel, "flex items-center gap-1.5")}>
        {dot ? (
          <span className={cn("size-2 rounded-full", dot)} aria-hidden />
        ) : null}
        {label}
      </dt>
      <dd className="flex items-baseline gap-2">
        <span className="font-display tabular text-4xl leading-none font-extrabold md:text-5xl">
          {value.toLocaleString("en-US")}
        </span>
        {note ? (
          <span className="text-muted-foreground tabular text-sm">{note}</span>
        ) : null}
      </dd>
    </div>
  );
}

/** Where every player who entered stands: the numbers, then one bar. */
function Scoreboard({
  counts,
  scopeLabel,
  kind,
}: {
  counts: WireCounts;
  scopeLabel: string;
  kind: TrackerKind;
}) {
  const copy = TRACKER_COPY[kind];
  // Announced players aren't in the portal yet: they get their own tally
  // and stay out of the entered total and its shares.
  const entered = counts.all - counts.announced;
  return (
    <section
      aria-label={`${scopeLabel} so far`}
      className="flex flex-col gap-4"
    >
      <dl className="grid grid-cols-2 gap-y-4 sm:flex sm:divide-x">
        <Tally label={copy.tallies.all} value={entered} />
        <Tally
          label="Committed"
          value={counts.committed}
          note={share(counts.committed, entered)}
          dot="bg-new"
        />
        <Tally
          label={copy.tallies.entered}
          value={counts.entered}
          note={share(counts.entered, entered)}
          dot="bg-up"
        />
        <Tally
          label="Withdrawn"
          value={counts.withdrawn}
          note={share(counts.withdrawn, entered)}
          dot="bg-muted-foreground/60"
        />
        {counts.announced > 0 ? (
          <Tally
            label="Announced"
            value={counts.announced}
            note="Not in yet"
            dot="bg-amber-500"
          />
        ) : null}
      </dl>
    </section>
  );
}

/** A school's name from a page's schools, for a filter picked before the list loads. */
function pickedSchoolName(data: PortalWireData, key: string) {
  for (const row of data.rows) {
    for (const place of [row.origin, row.destination]) {
      const view = schoolView(data, place);
      if (view?.key === key) return view.name;
    }
  }
  return null;
}

/**
 * The tracker: the cycle's numbers, the filters, and a list of players.
 * The server renders the default view's first page; any other view (a
 * filter, a sort, another page) is one page of JSON, filtered and counted in
 * Postgres. Filters live in the URL so a view can be shared, but the server
 * never reads them, so the page stays static.
 */
export function WireView({
  initial,
  jsonUrl,
  schoolsUrl,
  scope,
}: {
  /** The default view's first page. */
  initial: PortalWirePage;
  /** One page as JSON; takes the same query string as the page. */
  jsonUrl: string;
  /** The school filter's choices, loaded when it first opens. */
  schoolsUrl: string;
  scope: WireScopeProps;
}) {
  const copy = TRACKER_COPY[scope.kind];
  const [filters, setFilters] = useState<WireFilters>(EMPTY_FILTERS);
  const [data, setData] = useState<PortalWirePage>(initial);
  /** Bumped by "Try again" to run the same request once more. */
  const [attempt, setAttempt] = useState(0);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "error">(
    "idle",
  );
  const [moreState, setMoreState] = useState<"idle" | "loading" | "error">(
    "idle",
  );
  const moreRequest = useRef<AbortController | null>(null);
  const [schoolList, setSchoolList] = useState<WireSchoolOption[] | null>(null);
  const [schoolsFailed, setSchoolsFailed] = useState(false);
  const schoolsAsked = useRef(false);

  const loadSchools = useCallback(() => {
    if (schoolsAsked.current) return;
    schoolsAsked.current = true;
    setSchoolsFailed(false);
    fetch(schoolsUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ schools: WireSchoolOption[] }>;
      })
      .then((body) => setSchoolList(body.schools))
      // Asked again the next time the picker opens.
      .catch(() => {
        schoolsAsked.current = false;
        setSchoolsFailed(true);
      });
  }, [schoolsUrl]);

  // Filters from a shared link. Until it's been read, the URL isn't written,
  // or the first render's empty filters would wipe it.
  const [urlRead, setUrlRead] = useState(false);
  useEffect(() => {
    // An old link's page number is dropped: by now its players have moved.
    const fromUrl = { ...filtersFromSearch(window.location.search), page: 1 };
    if (filtersToSearch(fromUrl)) setFilters(fromUrl);
    if (fromUrl.school) loadSchools();
    setUrlRead(true);
  }, [loadSchools]);

  // Every change asks the server for its first page. The last list stays up
  // while the next loads; a newer change cancels an older request, and any
  // Load more still on its way.
  const search = filtersToSearch(filters);
  const lastQuery = useRef(filters.q);
  useEffect(() => {
    if (!urlRead) return;
    moreRequest.current?.abort();
    setMoreState("idle");
    if (search !== window.location.search) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${search}`,
      );
    }
    const typing = filters.q !== lastQuery.current;
    lastQuery.current = filters.q;
    if (!search) {
      setData(initial);
      setLoadState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        setLoadState("loading");
        fetch(`${jsonUrl}${search}`, { signal: controller.signal })
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json() as Promise<PortalWirePage>;
          })
          .then((page) => {
            setData(page);
            setLoadState("idle");
          })
          .catch(() => {
            if (!controller.signal.aborted) setLoadState("error");
          });
      },
      typing ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, filters.q, initial, jsonUrl, urlRead, attempt]);

  const { counts, total, page, pageSize } = data;
  const hasMore = page * pageSize < total;

  /** The next page, under the players already showing. */
  const loadMore = () => {
    moreRequest.current?.abort();
    const controller = new AbortController();
    moreRequest.current = controller;
    setMoreState("loading");
    fetch(`${jsonUrl}${filtersToSearch({ ...filters, page: page + 1 })}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<PortalWirePage>;
      })
      .then((next) => {
        setData((current) => appendWirePage(current, next));
        setMoreState("idle");
      })
      .catch(() => {
        if (!controller.signal.aborted) setMoreState("error");
      });
  };
  const visible = useMemo(() => groupWirePlayers(data.rows), [data.rows]);
  const levels = useMemo(() => levelOptions(data.levels), [data.levels]);
  const schools = useMemo(
    () => schoolOptionsAt(schoolList ?? [], data.levels, filters.level),
    [schoolList, data.levels, filters.level],
  );
  const levelName = levels.find((level) => level.slug === filters.level)?.name;
  const schoolName =
    schoolList?.find((school) => school.key === filters.school)?.name ??
    pickedSchoolName(data, filters.school);
  const narrowing = activeFilterCount(filters);
  const sportLabel =
    scope.sports.find((item) => item.slug === scope.sport)?.label ??
    scope.sport;

  const set = (patch: Partial<WireFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));

  const clearFilters = () => set({ ...EMPTY_FILTERS, sort: filters.sort });
  // A school picked under another division may not be in this one.
  const setLevel = (level: string) => set({ level, school: "" });

  const positions = POSITIONS_BY_SPORT[scope.sport] ?? [];
  const tabs = statusTabs(scope.kind);
  const divisionOptions = levels.map((level) => ({
    value: level.slug,
    label: level.name,
    nested: level.nested,
  }));

  /** The short filters, with every choice showing: in the sidebar and the drawer. */
  const shortFilters = (
    <>
      <FilterChips
        label="Status"
        value={filters.status}
        onChange={(status) => set({ status: status as WireFilters["status"] })}
        choices={tabs
          .filter((tab) => tab.value)
          .map((tab) => ({
            value: tab.value,
            label: tab.label,
            hint: counts[tab.value as keyof WireCounts].toLocaleString("en-US"),
          }))}
      />
      {/* College classes and grad transfers are a transfer's; a recruit's
          class is the page itself. */}
      {copy.transferFilters ? (
        <>
          <FilterChips
            label="Class"
            value={filters.playerClass}
            onChange={(playerClass) => set({ playerClass })}
            choices={PLAYER_CLASSES.map((item) => ({
              value: item.code,
              label: item.code,
            }))}
          />
          <GradToggle
            checked={filters.gradTransfer}
            onChange={(gradTransfer) => set({ gradTransfer })}
          />
        </>
      ) : null}
    </>
  );

  /** The long filters, as the drawer's rows. The sidebar has a picker for each. */
  const longFilters: ListFilterField[] = [
    {
      key: "school",
      label: "School",
      allLabel: "All schools",
      value: filters.school ? [filters.school] : [],
      valueLabel: schoolName ?? "Selected school",
      choices: schools.map((option) => ({
        value: option.key,
        label: option.name,
        icon: (
          <TeamMark
            image={option.school?.image ?? null}
            shortName={option.school?.shortName ?? option.name}
            abbreviation={option.school?.abbreviation}
            name={option.school?.name ?? option.name}
            size="xs"
          />
        ),
      })),
      onChange: ([school = ""]) => set({ school }),
      state: schoolList ? undefined : schoolsFailed ? "error" : "loading",
      onOpen: loadSchools,
    },
    {
      key: "division",
      label: "Division",
      allLabel: "All divisions",
      value: filters.level ? [filters.level] : [],
      valueLabel: levelName,
      choices: divisionOptions,
      onChange: ([level = ""]) => setLevel(level),
    },
    {
      key: "position",
      label: "Position",
      allLabel: "All positions",
      value: filters.position,
      multiple: true,
      choices: positionGroups(scope.sport, positions).flatMap((group) =>
        group.positions.map((position) => ({
          value: position.code,
          label: position.code,
          hint: position.label,
          group: group.label,
        })),
      ),
      onChange: (position) => set({ position: [...position].sort() }),
    },
  ];
  // A transfer's, like class: every recruit has all of theirs.
  const eligibility = copy.transferFilters ? data.eligibility : null;
  if (eligibility) {
    longFilters.push({
      key: "eligibility",
      label: "Eligibility left",
      allLabel: eligibilitySummary([]),
      value: filters.eligibility.map(String),
      valueLabel: eligibilitySummary(filters.eligibility),
      multiple: true,
      choices: eligibilityChoices(eligibility, filters.eligibility).map(
        ({ years, players }) => ({
          value: String(years),
          label: String(years),
          count: players.toLocaleString("en-US"),
          hint: `${yearsLeft(years)}: ${players.toLocaleString("en-US")} ${players === 1 ? "player" : "players"}`,
        }),
      ),
      note: (
        <>
          {eligibility.unknown ? (
            <p>
              <span className="tabular">
                {eligibility.unknown.toLocaleString("en-US")}
              </span>{" "}
              haven't reported
            </p>
          ) : null}
          <p>{ELIGIBILITY_NOTE}</p>
        </>
      ),
      onChange: (years) =>
        set({ eligibility: years.map(Number).sort((a, b) => a - b) }),
    });
  }

  type Chip = { key: string; label: string; clear: Partial<WireFilters> };
  const chips: Chip[] = [];
  if (filters.status) {
    chips.push({
      key: "status",
      label:
        // `filtersFromSearch` only lets known statuses through.
        tabs.find((tab) => tab.value === filters.status)!.label,
      clear: { status: "" },
    });
  }
  if (filters.q)
    chips.push({ key: "q", label: `“${filters.q}”`, clear: { q: "" } });
  if (filters.level) {
    chips.push({
      key: "level",
      label: levelName ?? filters.level,
      clear: { level: "", school: "" },
    });
  }
  if (filters.school) {
    chips.push({
      key: "school",
      label: schoolName ?? "School",
      clear: { school: "" },
    });
  }
  for (const code of filters.position) {
    chips.push({
      key: `position-${code}`,
      label: code,
      clear: { position: filters.position.filter((item) => item !== code) },
    });
  }
  if (filters.playerClass) {
    chips.push({
      key: "class",
      label: filters.playerClass,
      clear: { playerClass: "" },
    });
  }
  for (const years of filters.eligibility) {
    chips.push({
      key: `eligibility-${years}`,
      label: yearsLeft(years),
      clear: {
        eligibility: filters.eligibility.filter((item) => item !== years),
      },
    });
  }
  if (filters.gradTransfer) {
    chips.push({
      key: "grad",
      label: "Grad transfers",
      clear: { gradTransfer: false },
    });
  }

  return (
    <div className="grid min-w-0 grid-cols-1 content-start gap-4">
      <Scoreboard
        counts={counts}
        scopeLabel={`${levelName ?? sportLabel} ${scope.year}`}
        kind={scope.kind}
      />
      {/* Filters beside the list on wide screens, in a drawer below that. */}
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside
          aria-label="Filters"
          className="bg-card hidden gap-5 rounded-xl border p-4 shadow-xs lg:sticky lg:top-20 lg:grid"
        >
          <SidebarField label="School">
            <SchoolCombobox
              className={cn(trigger(Boolean(filters.school)), "w-full")}
              options={schools}
              value={filters.school}
              onChange={(school) => set({ school })}
              onOpen={loadSchools}
            />
          </SidebarField>
          <SidebarField label="Division">
            <FilterSelect
              label="Divisions"
              value={filters.level}
              onChange={setLevel}
              options={divisionOptions}
              className="w-full"
            />
          </SidebarField>
          <SidebarField label="Position">
            <PositionCombobox
              className={cn(trigger(filters.position.length > 0), "w-full")}
              groups={positionGroups(scope.sport, positions)}
              value={filters.position}
              onChange={(position) => set({ position: [...position].sort() })}
            />
          </SidebarField>
          {eligibility ? (
            <SidebarField label="Eligibility left" info={<EligibilityInfo />}>
              <EligibilitySelect
                className={cn(
                  trigger(filters.eligibility.length > 0),
                  "w-full",
                )}
                value={filters.eligibility}
                counts={eligibility}
                onChange={(years) => set({ eligibility: years })}
              />
            </SidebarField>
          ) : null}
          {shortFilters}
        </aside>
        <div className="grid min-w-0 grid-cols-1 content-start gap-4">
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-auto sm:flex-1">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <Input
                  type="search"
                  aria-label="Search player or school"
                  placeholder="Search player or school"
                  className="h-9 pl-8"
                  value={filters.q}
                  onChange={(event) => set({ q: event.target.value })}
                />
              </div>
              <FilterDrawer
                active={narrowing}
                total={total}
                fields={longFilters}
                onClear={clearFilters}
                className="flex-1 sm:flex-none lg:hidden"
              >
                {shortFilters}
              </FilterDrawer>
              <Select
                value={filters.sort}
                onValueChange={(sort) =>
                  set({ sort: sort as WireFilters["sort"] })
                }
              >
                <SelectTrigger
                  aria-label="Sort"
                  className="h-9 min-w-0 flex-1 shadow-xs sm:w-40 sm:flex-none"
                >
                  <SelectValue>
                    {
                      WIRE_SORTS.find((item) => item.value === filters.sort)
                        ?.label
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {WIRE_SORTS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground" aria-live="polite">
                {loadState === "loading"
                  ? "Loading players…"
                  : loadState === "error"
                    ? "Couldn't load these players."
                    : total === 0
                      ? "No players"
                      : `Showing ${visible.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`}
              </span>
              {loadState === "error" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAttempt((current) => current + 1)}
                >
                  Try again
                </Button>
              ) : null}
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  aria-label={`Remove filter: ${chip.label}`}
                  onClick={() => set(chip.clear)}
                  className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium"
                >
                  {chip.label}
                  <X className="size-3" aria-hidden />
                </button>
              ))}
              {narrowing ? (
                <button
                  type="button"
                  className="text-primary font-medium hover:underline"
                  onClick={clearFilters}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <Legend kind={scope.kind} />

          <div className="@container/portal grid gap-2">
            <div
              className={cn(
                PORTAL_GRID,
                "bg-muted/60 hidden rounded-lg border border-transparent px-4 py-2 @min-[40rem]/portal:grid",
              )}
              aria-hidden
            >
              <div className={cn(headLabel, "[grid-area:player]")}>Player</div>
              <div className={cn(headLabel, "[grid-area:pos]")}>Pos</div>
              <div className={cn(headLabel, "[grid-area:status]")}>Status</div>
              <div className={cn(headLabel, "[grid-area:chain]")}>
                {copy.chainHead}
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="text-muted-foreground rounded-xl border border-dashed py-12 text-center text-sm">
                {initial.counts.all === 0
                  ? copy.empty
                  : "No players match these filters."}
              </p>
            ) : (
              <ol
                className={cn(
                  "grid gap-2 transition-opacity",
                  loadState === "loading" && "opacity-60",
                )}
                aria-busy={loadState === "loading"}
              >
                {visible.map((player) => (
                  <PlayerRow
                    key={player.recruitmentId}
                    data={data}
                    player={player}
                    kind={scope.kind}
                  />
                ))}
              </ol>
            )}
          </div>

          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <Info className="size-3.5 shrink-0" aria-hidden />
            {copy.footnote}
          </p>

          {hasMore && loadState !== "loading" ? (
            <div className="grid justify-items-center gap-2">
              <Button
                variant="outline"
                disabled={moreState === "loading"}
                onClick={loadMore}
              >
                {moreState === "loading" ? "Loading…" : "Load more"}
              </Button>
              {moreState === "error" ? (
                <p className="text-muted-foreground text-xs" role="status">
                  Couldn't load more players. Press Load more to try again.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

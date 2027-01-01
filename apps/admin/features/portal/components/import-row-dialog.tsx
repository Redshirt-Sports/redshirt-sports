"use client";

import {
  EVENT_SOURCE_TYPES,
  filledPastPrefixes,
  isImportYes,
  PLAYER_CLASSES,
  PORTAL_IMPORT_PAST_PREFIXES,
  PORTAL_SPORT_SLUGS,
  type PortalImportColumn,
  type PortalImportPastPrefix,
  type PortalImportRecord,
  type PortalImportResult,
} from "@redshirt-sports/db/portal";
import { Button } from "@redshirt-sports/ui/components/button";
import { Checkbox } from "@redshirt-sports/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@redshirt-sports/ui/components/dialog";
import { Label } from "@redshirt-sports/ui/components/label";
import { type ReactNode, useId, useState } from "react";

import {
  OptionSelect,
  positionOptions,
  SchoolPicker,
  SOURCE_LABELS,
  TextField,
} from "@/features/portal/components/fields";

const DATE_HINT = "2026-12-08";

const CLASS_OPTIONS = PLAYER_CLASSES.map((item) => ({
  value: item.code as string,
  label: `${item.code} · ${item.label}`,
}));
const SPORT_OPTIONS = PORTAL_SPORT_SLUGS.map((slug) => ({
  value: slug,
  label: slug,
}));
const SOURCE_OPTIONS = EVENT_SOURCE_TYPES.map((type) => ({
  value: type as string,
  label: SOURCE_LABELS[type],
}));
const STATUS_OPTIONS = [
  { value: "entered", label: "Entered" },
  { value: "announced", label: "Announced" },
];

/** "the school before that" in order, for each block's heading. */
const PAST_TITLES: Record<PortalImportPastPrefix, string> = {
  past_: "Previous school",
  past_2_: "School before that (2)",
  past_3_: "School before that (3)",
  past_4_: "School before that (4)",
};

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 border-t pt-4">
      <legend className="float-left text-sm font-semibold">{title}</legend>
      <div className="flex flex-wrap items-end gap-3">{children}</div>
    </fieldset>
  );
}

/**
 * Edit one row of the import, every column the sheet can hold. `saved` is the
 * row's result once it's a player on file: what identifies the entry is then
 * fixed, and so are earlier transfers already recorded.
 *
 * `onSave` returns why it couldn't be saved, shown here so nothing typed is
 * lost, or null when it's done.
 */
export function ImportRowDialog({
  line,
  name,
  record,
  problem: initialProblem,
  saved,
  onSave,
  onClose,
}: {
  line: number;
  name: string;
  record: PortalImportRecord;
  /** What the last check said was wrong with the row. */
  problem: string | null;
  saved: PortalImportResult | null;
  onSave: (record: PortalImportRecord) => Promise<string | null>;
  onClose: () => void;
}) {
  const gradId = useId();
  const enrolledId = useId();
  const newPlayerId = useId();
  const [draft, setDraft] = useState(record);
  const [problem, setProblem] = useState(initialProblem);
  const [saving, setSaving] = useState(false);

  const original = filledPastPrefixes((column) => record[column] ?? "");
  const [pastShown, setPastShown] = useState(() =>
    Math.max(
      0,
      ...original.map(
        (prefix) => PORTAL_IMPORT_PAST_PREFIXES.indexOf(prefix) + 1,
      ),
    ),
  );

  const get = (column: PortalImportColumn) => draft[column] ?? "";
  const set = (patch: PortalImportRecord) =>
    setDraft((current) => ({ ...current, ...patch }));

  const field = (
    column: PortalImportColumn,
    label: string,
    props: {
      className?: string;
      placeholder?: string;
      disabled?: boolean;
    } = {},
  ) => (
    <TextField
      label={label}
      value={get(column)}
      onChange={(value) => set({ [column]: value })}
      {...props}
    />
  );

  const choice = (
    column: PortalImportColumn,
    label: string,
    options: Array<{ value: string; label: string }>,
    normalize: (value: string) => string,
    className?: string,
  ) => {
    const value = normalize(get(column));
    // Keep what the sheet said in view when it isn't one of the choices.
    const known = !value || options.some((option) => option.value === value);
    return (
      <OptionSelect
        label={label}
        value={value}
        onChange={(next) => set({ [column]: next })}
        options={
          known
            ? options
            : [{ value, label: `${value} (not valid)` }, ...options]
        }
        className={className}
      />
    );
  };

  const check = (column: PortalImportColumn, id: string, label: string) => (
    <div className="flex items-center gap-2 pb-2">
      <Checkbox
        id={id}
        checked={isImportYes(get(column))}
        onCheckedChange={(checked) =>
          set({ [column]: checked === true ? "yes" : "" })
        }
      />
      <Label htmlFor={id}>{label}</Label>
    </div>
  );

  const school = (
    nameColumn: PortalImportColumn,
    idColumn: PortalImportColumn,
    label: string,
    {
      optional = true,
      placeholder,
    }: { optional?: boolean; placeholder?: string } = {},
  ) => (
    <SchoolPicker
      label={label}
      placeholder={placeholder}
      value={{
        schoolId: get(idColumn) || null,
        // Not passed as a typed name: the sheet's names are looked up.
        schoolName: null,
        label: get(nameColumn) || get(idColumn),
      }}
      onChange={(next) =>
        set({ [nameColumn]: next.label, [idColumn]: next.schoolId ?? "" })
      }
      onClear={
        optional ? () => set({ [nameColumn]: "", [idColumn]: "" }) : undefined
      }
    />
  );

  const fixed = (label: string, value: string) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm leading-none font-medium">{label}</span>
      <p className="py-2 text-sm">{value || "Not set"}</p>
    </div>
  );

  async function save() {
    setSaving(true);
    setProblem(null);
    try {
      const failed = await onSave(draft);
      if (failed === null) return onClose();
      setProblem(failed);
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : "Something went wrong.",
      );
    }
    setSaving(false);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            Edit row {line}: {name}
          </DialogTitle>
          <DialogDescription>
            {saved
              ? "Everything filled in here is saved to the player. Push to site to publish it."
              : "Changes this import only, not your CSV file. The row is checked again when you save."}
          </DialogDescription>
        </DialogHeader>

        {/* Always there, so a problem found on save is read out. */}
        <p role="alert" className="text-destructive text-sm empty:hidden">
          {problem}
        </p>

        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            // A picker's search form sits in a portal but still bubbles here.
            if (event.target === event.currentTarget) void save();
          }}
        >
          <Group title="Player">
            {field("first_name", "First name")}
            {field("last_name", "Last name")}
            {field("suffix", "Suffix", { className: "w-20" })}
            {field("hometown_city", "Hometown city")}
            {field("hometown_state", "Hometown state", { className: "w-28" })}
            {field("high_school", "High school")}
            {field("espn_id", "ESPN id", { className: "w-28" })}
            {saved ? null : (
              <>
                {field("player_id", "Existing player id", {
                  className: "w-32",
                })}
                {check(
                  "new_player",
                  newPlayerId,
                  "New player, not a duplicate",
                )}
              </>
            )}
          </Group>

          <Group title="Portal entry">
            {saved
              ? fixed("Sport", get("sport"))
              : choice("sport", "Sport", SPORT_OPTIONS, (value) =>
                  value.toLowerCase(),
                )}
            {saved
              ? fixed("Cycle", get("cycle_year"))
              : field("cycle_year", "Cycle", { className: "w-24" })}
            {choice(
              "status",
              "Status",
              STATUS_OPTIONS,
              // Once saved, a blank was taken as entered. Before that it
              // stays blank: it won't enter a player who has announced.
              (value) => value.toLowerCase() || (saved ? "entered" : ""),
              "w-36",
            )}
            {field("entered_at", "Entered or announced", {
              placeholder: DATE_HINT,
            })}
            {school("origin_school", "origin_school_id", "Leaving", {
              optional: false,
            })}
            {field("origin_start_year", "There since", { className: "w-24" })}
            {choice(
              "position",
              "Position",
              positionOptions(get("sport").toLowerCase()),
              (value) => value.toUpperCase(),
              "w-56",
            )}
            {field("height", "Height", {
              className: "w-24",
              placeholder: "6-2",
            })}
            {field("weight", "Weight (lb)", { className: "w-24" })}
            {choice("class", "Class", CLASS_OPTIONS, (value) =>
              value.toUpperCase(),
            )}
            {field("eligibility_years", "Years left", { className: "w-24" })}
            {check("grad_transfer", gradId, "Grad transfer")}
          </Group>

          <Group title="Moves since">
            {school("committed_school", "committed_school_id", "Committed to")}
            {field("committed_at", "Committed on", { placeholder: DATE_HINT })}
            {school("signed_school", "signed_school_id", "Signed with", {
              placeholder: "Same as committed",
            })}
            {field("signed_at", "Signed on", { placeholder: DATE_HINT })}
            {field("withdrew_at", "Withdrew on", { placeholder: DATE_HINT })}
            {check("enrolled", enrolledId, "Enrolled")}
          </Group>

          {PORTAL_IMPORT_PAST_PREFIXES.slice(0, pastShown).map(
            (prefix, index) => {
              const result = saved?.past[original.indexOf(prefix)];
              const onFile =
                result?.outcome === "recorded" ||
                result?.outcome === "unchanged";
              const title = PAST_TITLES[prefix];
              const transferOnFile =
                onFile && Boolean(record[`${prefix}entered_at`]);
              return (
                <Group key={prefix} title={title}>
                  {onFile ? (
                    <>
                      {fixed(
                        "School they left",
                        get(`${prefix}from_school`) ||
                          get(`${prefix}from_school_id`),
                      )}
                      {fixed(
                        "Seasons",
                        [
                          get(`${prefix}from_start_year`),
                          get(`${prefix}from_end_year`),
                        ]
                          .filter(Boolean)
                          .join(" to "),
                      )}
                    </>
                  ) : (
                    <>
                      {school(
                        `${prefix}from_school`,
                        `${prefix}from_school_id`,
                        "School they left",
                      )}
                      {field(`${prefix}from_start_year`, "First season", {
                        className: "w-24",
                      })}
                      {field(`${prefix}from_end_year`, "Last season", {
                        className: "w-24",
                      })}
                      {school(
                        `${prefix}to_school`,
                        `${prefix}to_school_id`,
                        "Moved to",
                        {
                          placeholder:
                            index === 0
                              ? "The school they're leaving"
                              : "The school above",
                        },
                      )}
                    </>
                  )}
                  {transferOnFile ? (
                    <p className="text-muted-foreground w-full text-sm">
                      Already recorded. Fix it on the player&apos;s page.
                    </p>
                  ) : (
                    <>
                      {field(`${prefix}entered_at`, "Entered portal", {
                        placeholder: DATE_HINT,
                      })}
                      {field(`${prefix}committed_at`, "Committed on", {
                        placeholder: DATE_HINT,
                      })}
                      {field(`${prefix}signed_at`, "Signed on", {
                        placeholder: DATE_HINT,
                      })}
                      {choice(
                        `${prefix}class`,
                        "Class then",
                        CLASS_OPTIONS,
                        (value) => value.toUpperCase(),
                      )}
                    </>
                  )}
                </Group>
              );
            },
          )}
          {pastShown < PORTAL_IMPORT_PAST_PREFIXES.length ? (
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPastShown((shown) => shown + 1)}
              >
                Add an earlier school
              </Button>
            </div>
          ) : null}

          {saved ? null : (
            <Group title="Source (private)">
              {choice("source_type", "Type", SOURCE_OPTIONS, (value) =>
                value.toLowerCase(),
              )}
              {field("source_url", "Link", {
                className: "w-64",
                placeholder: "https://",
              })}
              {field("source_note", "Note", { className: "w-64" })}
            </Group>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : saved ? "Save changes" : "Save and check"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

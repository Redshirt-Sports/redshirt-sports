"use client";

import {
  importRecordToRow,
  type ParsedPortalCsv,
  PORTAL_IMPORT_BATCH_SIZE,
  PORTAL_IMPORT_COLUMNS,
  PORTAL_IMPORT_PAST_PREFIXES,
  PORTAL_IMPORT_TEMPLATE,
  type PortalImportOutcome,
  type PortalImportRecord,
  type PortalImportResult,
  parsePortalCsv,
} from "@redshirt-sports/db/portal";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import { Checkbox } from "@redshirt-sports/ui/components/checkbox";
import { Label } from "@redshirt-sports/ui/components/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@redshirt-sports/ui/components/table";
import { toast } from "@redshirt-sports/ui/components/toast";
import Link from "next/link";
import { useId, useLayoutEffect, useMemo, useState } from "react";

import { ImportRowDialog } from "@/features/portal/components/import-row-dialog";
import {
  applyPortalImport,
  previewPortalImport,
  updatePortalImport,
} from "@/features/portal/portal-actions";

type Phase =
  | { step: "pick" }
  | { step: "previewing" | "importing"; done: number }
  | { step: "previewed" | "imported"; results: PortalImportResult[] };

const OUTCOME: Record<
  PortalImportOutcome,
  { label: string; preview: string; tone: string }
> = {
  created: {
    label: "Created",
    preview: "New player",
    tone: "border-emerald-500/40 bg-emerald-500/10",
  },
  opened: {
    label: "Entry opened",
    preview: "Existing player",
    tone: "border-emerald-500/40 bg-emerald-500/10",
  },
  updated: {
    label: "Updated",
    preview: "Adds moves",
    tone: "border-sky-500/40 bg-sky-500/10",
  },
  staged: {
    label: "Announced",
    preview: "To announced",
    tone: "border-amber-500/40 bg-amber-500/10",
  },
  entered: {
    label: "Entered",
    preview: "To entered",
    tone: "border-emerald-500/40 bg-emerald-500/10",
  },
  unchanged: { label: "Unchanged", preview: "No change", tone: "" },
  skipped: {
    label: "Skipped",
    preview: "Will skip",
    tone: "border-destructive/40 bg-destructive/10",
  },
  failed: {
    label: "Failed",
    preview: "Error",
    tone: "border-destructive/40 bg-destructive/10",
  },
};

/** Run `rows` through `action` in batches, reporting progress. */
async function inBatches(
  rows: Array<ReturnType<typeof importRecordToRow>>,
  action: typeof previewPortalImport,
  allowUnlistedSchools: boolean,
  onProgress: (done: number) => void,
) {
  const results: PortalImportResult[] = [];
  for (let start = 0; start < rows.length; start += PORTAL_IMPORT_BATCH_SIZE) {
    const batch = rows.slice(start, start + PORTAL_IMPORT_BATCH_SIZE);
    results.push(
      ...(await action({
        rows: batch,
        firstLine: start + 1,
        allowUnlistedSchools,
      })),
    );
    onProgress(results.length);
  }
  return results;
}

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([`${PORTAL_IMPORT_TEMPLATE}\n`], { type: "text/csv" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "portal-import-template.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Each visit starts with no file. Next keeps a page's state when you leave it
 * and shows it again when you come back, so leaving swaps in a fresh import.
 * An import still running finishes either way.
 */
export function PortalImport() {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((current) => current + 1), []);
  return <ImportDesk key={visit} />;
}

const replaceAt = <T,>(items: T[], index: number, next: T) =>
  items.map((item, i) => (i === index ? next : item));

const NEEDS_FIXING: PortalImportOutcome[] = ["skipped", "failed"];

function ImportDesk() {
  const fileId = useId();
  const unlistedId = useId();
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedPortalCsv | null>(null);
  const [allowUnlisted, setAllowUnlisted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "pick" });
  /** The row being edited, by its place in the file from 0. */
  const [editing, setEditing] = useState<number | null>(null);

  const busy = phase.step === "previewing" || phase.step === "importing";
  const records = parsed?.records ?? [];
  const ready = parsed !== null && parsed.missingColumns.length === 0;

  async function pick(file: File | undefined) {
    setPhase({ step: "pick" });
    if (!file) {
      setFileName(null);
      setParsed(null);
      return;
    }
    setFileName(file.name);
    setParsed(parsePortalCsv(await file.text()));
  }

  async function run(apply: boolean) {
    if (!ready) return;
    setPhase({ step: apply ? "importing" : "previewing", done: 0 });
    try {
      const results = await inBatches(
        records.map((record) => importRecordToRow(record)),
        apply ? applyPortalImport : previewPortalImport,
        allowUnlisted,
        (done) => setPhase({ step: apply ? "importing" : "previewing", done }),
      );
      setPhase({ step: apply ? "imported" : "previewed", results });
      if (apply) toast.success("Imported. Push to site to publish.");
    } catch (error) {
      // A batch that never came back: earlier batches may already be saved.
      setPhase({ step: "pick" });
      toast.error(
        `${apply ? "Import" : "Preview"} stopped: ${error instanceof Error ? error.message : "something went wrong"}.${apply ? " Rows before it may be saved; preview again to see where it stands." : ""}`,
      );
    }
  }

  const results =
    phase.step === "previewed" || phase.step === "imported"
      ? phase.results
      : null;
  const imported = phase.step === "imported";

  /** Save an edited row, and say what's still wrong with it, if anything. */
  async function saveRow(index: number, record: PortalImportRecord) {
    const last = results?.[index];
    const before = records[index];
    if (!last || !before) return null;
    const row = importRecordToRow(record);
    const line = index + 1;
    const onFile = imported && last.playerId !== undefined;
    const [result] = onFile
      ? [
          await updatePortalImport({
            playerId: last.playerId,
            line,
            before: importRecordToRow(before),
            after: row,
            allowUnlistedSchools: allowUnlisted,
          }),
        ]
      : await (imported ? applyPortalImport : previewPortalImport)({
          rows: [row],
          firstLine: line,
          allowUnlistedSchools: allowUnlisted,
        });
    if (!result) return "The row didn't come back. Try again.";
    const refused = NEEDS_FIXING.includes(result.outcome);
    // A refused edit to a saved player leaves the row as it was last saved:
    // the next try is compared with that.
    if (onFile && refused) return result.note;

    setParsed((current) =>
      current
        ? { ...current, records: replaceAt(current.records, index, record) }
        : current,
    );
    setPhase((current) =>
      "results" in current
        ? { ...current, results: replaceAt(current.results, index, result) }
        : current,
    );
    if (refused) return result.note;
    toast.success(
      imported ? `${result.name}: ${result.note}.` : `Row ${line} updated.`,
    );
    return null;
  }

  const editedResult = editing === null ? undefined : results?.[editing];
  const editedRecord = editing === null ? undefined : records[editing];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl border p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Label htmlFor={fileId} className="sr-only">
            CSV file
          </Label>
          <input
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => void pick(event.target.files?.[0])}
            className="file:bg-muted file:text-foreground text-sm file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-1.5 file:text-sm file:font-medium"
          />
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            Download template
          </Button>
        </div>
        <p className="text-muted-foreground text-sm">
          From Excel or Google Sheets, save or download as CSV. The first row
          names the columns, in any order.
        </p>

        {parsed ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              <span className="font-medium">{fileName}</span>: {records.length}{" "}
              {records.length === 1 ? "player" : "players"}
            </p>
            {parsed.missingColumns.length > 0 ? (
              <p className="text-destructive">
                Missing columns: {parsed.missingColumns.join(", ")}.
              </p>
            ) : null}
            {parsed.unknownColumns.length > 0 ? (
              <p className="text-amber-700 dark:text-amber-400">
                Not read (check the spelling):{" "}
                {parsed.unknownColumns.join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <Checkbox
            id={unlistedId}
            checked={allowUnlisted}
            disabled={busy}
            onCheckedChange={(checked) => {
              setAllowUnlisted(checked === true);
              setPhase({ step: "pick" });
            }}
          />
          <Label htmlFor={unlistedId} className="font-normal">
            Save schools that aren&apos;t on our list by name (they won&apos;t
            show under any division or conference filter)
          </Label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={phase.step === "previewed" ? "outline" : "default"}
            disabled={!ready || records.length === 0 || busy}
            onClick={() => void run(false)}
          >
            Preview
          </Button>
          <Button
            disabled={phase.step !== "previewed" || busy}
            onClick={() => void run(true)}
          >
            Import {records.length} {records.length === 1 ? "row" : "rows"}
          </Button>
          {busy ? (
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {phase.step === "importing" ? "Importing" : "Checking"}{" "}
              {phase.done} of {records.length}…
            </p>
          ) : null}
        </div>
      </section>

      {results ? (
        <Results results={results} imported={imported} onEdit={setEditing} />
      ) : null}
      {editing !== null && editedResult && editedRecord ? (
        <ImportRowDialog
          key={editing}
          line={editing + 1}
          name={editedResult.name}
          record={editedRecord}
          problem={
            NEEDS_FIXING.includes(editedResult.outcome)
              ? editedResult.note
              : null
          }
          saved={imported && editedResult.playerId ? editedResult : null}
          onSave={(record) => saveRow(editing, record)}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <Columns />
    </div>
  );
}

function Results({
  results,
  imported,
  onEdit,
}: {
  results: PortalImportResult[];
  imported: boolean;
  onEdit: (index: number) => void;
}) {
  const counts = useMemo(() => {
    const tally = new Map<PortalImportOutcome, number>();
    for (const result of results) {
      tally.set(result.outcome, (tally.get(result.outcome) ?? 0) + 1);
    }
    return [...tally];
  }, [results]);
  const pastCount = results.reduce(
    (sum, result) =>
      sum + result.past.filter((past) => past.outcome === "recorded").length,
    0,
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">
          {imported ? "Imported" : "Preview"}
        </h2>
        {counts.map(([outcome, count]) => (
          <Badge
            key={outcome}
            variant="outline"
            className={OUTCOME[outcome].tone}
          >
            {imported ? OUTCOME[outcome].label : OUTCOME[outcome].preview}:{" "}
            {count}
          </Badge>
        ))}
        {pastCount > 0 ? (
          <Badge variant="outline">
            Earlier transfers{imported ? "" : " to record"}: {pastCount}
          </Badge>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm">
        {imported ? (
          <>
            Saved, not live yet.{" "}
            <Link href="/portal" className="underline">
              Push to site
            </Link>{" "}
            from the portal desk to publish. Edit a row to correct it. Leaving
            this page clears the list.
          </>
        ) : (
          "Nothing saved yet. Edit a row to fix it here, or import and the skipped ones are left out."
        )}
      </p>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-14">Row</TableHead>
              <TableHead>Player</TableHead>
              <TableHead className="w-36">Result</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="w-20">
                <span className="sr-only">Edit</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.map((result, index) => (
              <TableRow key={result.line}>
                <TableCell className="text-muted-foreground tabular-nums">
                  {result.line}
                </TableCell>
                <TableCell className="font-medium">
                  {result.playerId ? (
                    <Link
                      href={`/portal/players/${result.playerId}`}
                      target="_blank"
                      className="hover:underline"
                    >
                      {result.name}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </Link>
                  ) : (
                    result.name
                  )}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={OUTCOME[result.outcome].tone}
                  >
                    {imported
                      ? OUTCOME[result.outcome].label
                      : OUTCOME[result.outcome].preview}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm whitespace-normal">
                  {result.note}
                  {result.past.map((past, pastIndex) => (
                    <span
                      key={pastIndex}
                      className={`block ${past.outcome === "skipped" || past.outcome === "failed" ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      Earlier transfer, {past.outcome}: {past.note}
                    </span>
                  ))}
                </TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onEdit(index)}
                  >
                    Edit
                    <span className="sr-only">
                      {" "}
                      row {result.line}, {result.name}
                    </span>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function Columns() {
  return (
    <details className="rounded-xl border p-4 text-sm">
      <summary className="cursor-pointer font-medium">Columns</summary>
      <p className="text-muted-foreground mt-2">
        Only sport, cycle_year, first_name, last_name, entered_at and
        origin_school are required. Leave the rest blank when you don&apos;t
        know them. A row matches an existing player by espn_id, else by name at
        the same school; set player_id or new_player when the preview says the
        name is ambiguous. For a player with several earlier schools, fill in
        one set of past_ columns per school, latest first:{" "}
        {PORTAL_IMPORT_PAST_PREFIXES.map(
          (prefix) => `${prefix}from_school`,
        ).join(", ")}
        . Each is assumed to lead to the school after it.
      </p>
      <p className="text-muted-foreground mt-2">
        To enter players who had only announced, import them again with entered
        in status and the day they entered in entered_at.
      </p>
      <dl className="mt-3 grid grid-cols-[minmax(10rem,auto)_1fr] gap-x-4 gap-y-1">
        {PORTAL_IMPORT_COLUMNS.map(([name, help]) => (
          <div key={name} className="contents">
            <dt className="font-mono text-xs leading-6">{name}</dt>
            <dd className="text-muted-foreground">{help}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

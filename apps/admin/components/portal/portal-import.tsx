"use client";

import { useAuth } from "@redshirt-sports/auth/client";
import {
  type ParsedPortalCsv,
  PORTAL_IMPORT_BATCH_SIZE,
  PORTAL_IMPORT_COLUMNS,
  PORTAL_IMPORT_TEMPLATE,
  type PortalImportOutcome,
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
import { useId, useMemo, useState } from "react";

import { applyPortalImport, previewPortalImport } from "@/actions/portal";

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
  rows: ParsedPortalCsv["rows"],
  action: typeof previewPortalImport,
  allowUnlistedSchools: boolean,
  onProgress: (done: number) => void,
  refreshSession: () => Promise<unknown>,
) {
  const results: PortalImportResult[] = [];
  for (let start = 0; start < rows.length; start += PORTAL_IMPORT_BATCH_SIZE) {
    const batch = rows.slice(start, start + PORTAL_IMPORT_BATCH_SIZE);
    const send = () =>
      action({ rows: batch, firstLine: start + 1, allowUnlistedSchools });
    let sent = await send();
    if (!sent) {
      // The session token lapsed mid-run. Nothing was written, so resend.
      await refreshSession();
      sent = await send();
    }
    if (!sent) throw new Error("you've been signed out, so sign in again");
    results.push(...sent);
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

export function PortalImport() {
  const { getToken } = useAuth();
  const fileId = useId();
  const unlistedId = useId();
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedPortalCsv | null>(null);
  const [allowUnlisted, setAllowUnlisted] = useState(false);
  const [phase, setPhase] = useState<Phase>({ step: "pick" });

  const busy = phase.step === "previewing" || phase.step === "importing";
  const rows = parsed?.rows ?? [];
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
        rows,
        apply ? applyPortalImport : previewPortalImport,
        allowUnlisted,
        (done) => setPhase({ step: apply ? "importing" : "previewing", done }),
        () => getToken({ skipCache: true }),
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
              <span className="font-medium">{fileName}</span>: {rows.length}{" "}
              {rows.length === 1 ? "player" : "players"}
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
            disabled={!ready || rows.length === 0 || busy}
            onClick={() => void run(false)}
          >
            Preview
          </Button>
          <Button
            disabled={phase.step !== "previewed" || busy}
            onClick={() => void run(true)}
          >
            Import {rows.length} {rows.length === 1 ? "row" : "rows"}
          </Button>
          {busy ? (
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {phase.step === "importing" ? "Importing" : "Checking"}{" "}
              {phase.done} of {rows.length}…
            </p>
          ) : null}
        </div>
      </section>

      {phase.step === "previewed" || phase.step === "imported" ? (
        <Results results={phase.results} imported={phase.step === "imported"} />
      ) : null}

      <Columns />
    </div>
  );
}

function Results({
  results,
  imported,
}: {
  results: PortalImportResult[];
  imported: boolean;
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
            from the portal desk to publish.
          </>
        ) : (
          "Nothing saved yet. Fix skipped rows in the sheet and preview again, or import and they'll be left out."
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
            </TableRow>
          </TableHeader>
          <TableBody>
            {results.map((result) => (
              <TableRow key={result.line}>
                <TableCell className="text-muted-foreground tabular-nums">
                  {result.line}
                </TableCell>
                <TableCell className="font-medium">
                  {result.playerId ? (
                    <Link
                      href={`/portal/players/${result.playerId}`}
                      className="hover:underline"
                    >
                      {result.name}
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
                  {result.past.map((past) => (
                    <span
                      key={past.note}
                      className={`block ${past.outcome === "skipped" || past.outcome === "failed" ? "text-destructive" : "text-muted-foreground"}`}
                    >
                      Earlier transfer, {past.outcome}: {past.note}
                    </span>
                  ))}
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
        name is ambiguous.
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

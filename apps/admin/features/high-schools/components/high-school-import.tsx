"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Label } from "@redshirt-sports/ui/components/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@redshirt-sports/ui/components/table";
import Link from "next/link";
import { useId, useLayoutEffect, useState } from "react";

import {
  importHighSchools,
  previewHighSchoolImport,
} from "@/features/high-schools/high-schools-actions";
import { placeOf } from "@/features/high-schools/high-schools-format";
import {
  HELD_LABEL,
  type HighSchoolImportPreview,
  MAX_UPLOAD_BYTES,
  SKIPPED_LABEL,
  zipCsv,
} from "@/features/high-schools/high-schools-import";

type Phase =
  | { step: "pick" | "checking" }
  | { step: "previewed" | "importing"; preview: HighSchoolImportPreview }
  | { step: "imported"; message: string }
  | { step: "failed"; message: string };

const number = (value: number) => value.toLocaleString("en-US");

/**
 * Add high schools from a spreadsheet. Each visit starts with no file: Next
 * keeps a page's state when you leave it, so leaving swaps in a fresh import.
 */
export function HighSchoolImport({
  base,
}: {
  base: "/portal" | "/recruiting";
}) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((current) => current + 1), []);
  return <ImportDesk key={visit} base={base} />;
}

function ImportDesk({ base }: { base: "/portal" | "/recruiting" }) {
  const fileId = useId();
  const helpId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>({ step: "pick" });
  const busy = phase.step === "checking" || phase.step === "importing";
  const preview = "preview" in phase ? phase.preview : null;
  const changes = preview ? preview.added + preview.filled : 0;

  async function upload() {
    if (!file) return null;
    const zipped = await zipCsv(file);
    if (zipped.size > MAX_UPLOAD_BYTES) {
      setPhase({
        step: "failed",
        message: "That file is too big. Split it into smaller CSVs.",
      });
      return null;
    }
    const form = new FormData();
    form.set("file", zipped, "schools.csv.gz");
    return form;
  }

  async function check() {
    setPhase({ step: "checking" });
    try {
      const form = await upload();
      if (!form) return;
      const result = await previewHighSchoolImport(form);
      setPhase(
        result.ok
          ? { step: "previewed", preview: result }
          : { step: "failed", message: result.message },
      );
    } catch {
      setPhase({
        step: "failed",
        message: "The preview didn't come back. Try again.",
      });
    }
  }

  async function save(shown: HighSchoolImportPreview) {
    setPhase({ step: "importing", preview: shown });
    try {
      const form = await upload();
      if (!form) return;
      const result = await importHighSchools(form);
      setPhase({
        step: result.ok ? "imported" : "failed",
        message: result.message,
      });
    } catch {
      setPhase({
        step: "failed",
        message:
          "The import didn't come back, and may have saved. Preview again to see what's left.",
      });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-xl border p-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fileId}>CSV file</Label>
          <input
            id={fileId}
            type="file"
            accept=".csv,text/csv"
            aria-describedby={helpId}
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPhase({ step: "pick" });
            }}
            className="file:bg-muted file:text-foreground text-sm file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-1.5 file:text-sm file:font-medium"
          />
          <p id={helpId} className="text-muted-foreground max-w-prose text-sm">
            Needs name, city and state columns. Mascot, colors, address, ZIP
            code, website, social links, abbreviation, other name and state
            association are read when they&apos;re there. Importing adds new
            schools and fills in blanks; it never changes what a school already
            has.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={preview ? "outline" : "default"}
            disabled={!file || busy}
            onClick={() => void check()}
          >
            Preview
          </Button>
          {preview ? (
            <Button
              disabled={busy || changes === 0}
              onClick={() => void save(preview)}
            >
              Import
            </Button>
          ) : null}
        </div>
        <p role="status" className="text-sm empty:hidden">
          {phase.step === "checking" ? "Checking the file…" : null}
          {phase.step === "importing" ? "Importing…" : null}
          {phase.step === "previewed"
            ? changes === 0
              ? "Nothing to import: every school in the file is on the list or needs a decision."
              : "Preview ready. Nothing is saved yet."
            : null}
          {phase.step === "imported" ? phase.message : null}
        </p>
        {phase.step === "failed" ? (
          <p role="alert" className="text-destructive text-sm">
            {phase.message}
          </p>
        ) : null}
      </section>
      {preview ? <Preview preview={preview} base={base} /> : null}
    </div>
  );
}

function Preview({
  preview,
  base,
}: {
  preview: HighSchoolImportPreview;
  base: "/portal" | "/recruiting";
}) {
  const totals: [string, number][] = [
    ["New schools to add", preview.added],
    ["Listed schools to check for blanks", preview.filled],
    ["Need a decision, left out", preview.heldCount],
    ["Rows left out", preview.skippedCount],
    ["Listed schools not in the file", preview.notInFile],
  ];
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Preview</h2>
        <dl className="grid max-w-md grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          {totals.map(([label, count]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="text-right font-medium tabular-nums">
                {number(count)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {preview.heldCount > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Need a decision</h2>
          <p className="text-muted-foreground max-w-prose text-sm">
            These schools on the list might be ones in the file, so neither is
            touched. Fix the name or town on the list, then preview again.
            {preview.held.length < preview.heldCount
              ? ` Showing the first ${number(preview.held.length)}.`
              : null}
          </p>
          <div className="rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>On the list</TableHead>
                  <TableHead>Why</TableHead>
                  <TableHead>In the file</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.held.map((held) => (
                  <TableRow key={held.listed.id}>
                    <TableCell className="whitespace-normal">
                      <Link
                        href={`${base}/high-schools?q=${encodeURIComponent(held.listed.name)}`}
                        target="_blank"
                        className="font-medium underline underline-offset-4"
                      >
                        {held.listed.name}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </Link>
                      <span className="text-muted-foreground block">
                        {placeOf(held.listed) || "No town"}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {HELD_LABEL[held.reason]}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {held.candidates.map((school) => (
                        <span
                          key={`${school.name}|${placeOf(school)}`}
                          className="block"
                        >
                          {school.name}, {placeOf(school)}
                        </span>
                      ))}
                      {held.more > 0 ? (
                        <span className="text-muted-foreground block">
                          and {number(held.more)} more
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}

      {preview.skippedCount > 0 ? (
        <details className="rounded-xl border p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            Rows left out ({number(preview.skippedCount)})
          </summary>
          {preview.skipped.length < preview.skippedCount ? (
            <p className="text-muted-foreground mt-2">
              Showing the first {number(preview.skipped.length)}.
            </p>
          ) : null}
          <Table className="mt-2">
            <TableHeader>
              <TableRow>
                <TableHead>School</TableHead>
                <TableHead>City, state</TableHead>
                <TableHead>Why</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.skipped.map((school, index) => (
                <TableRow key={index}>
                  <TableCell className="whitespace-normal">
                    {school.name || "No name"}
                  </TableCell>
                  <TableCell>{placeOf(school) || "None"}</TableCell>
                  <TableCell className="whitespace-normal">
                    {SKIPPED_LABEL[school.reason]}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </details>
      ) : null}
    </>
  );
}

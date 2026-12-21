"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { useActionState } from "react";

import {
  fetchAndLoadAllSeasons,
  fetchAndLoadConferences,
  fetchAndLoadDivisions,
  fetchAndLoadSchools,
  fetchAndLoadSports,
  fetchAndLoadSubdivisions,
  type LoaderResult,
} from "@/features/data-loaders/data-loaders-actions";

const LOADERS = {
  sports: fetchAndLoadSports,
  seasons: fetchAndLoadAllSeasons,
  divisions: fetchAndLoadDivisions,
  conferences: fetchAndLoadConferences,
  subdivisions: fetchAndLoadSubdivisions,
  schools: fetchAndLoadSchools,
} satisfies Record<string, () => Promise<LoaderResult>>;

export type LoaderName = keyof typeof LOADERS;

type LoaderState =
  | { status: "idle" }
  | { status: "done"; message: string }
  | { status: "failed"; error: string };

/** Runs one loader and says how it went. */
export function LoaderButton({
  name,
  label,
}: {
  name: LoaderName;
  /** What it loads, for the button's accessible name: "Sports". */
  label: string;
}) {
  const [state, run, pending] = useActionState(
    async (): Promise<LoaderState> => {
      const result = await LOADERS[name]();
      return result.ok
        ? { status: "done", message: result.message }
        : { status: "failed", error: result.error };
    },
    { status: "idle" },
  );

  return (
    <form action={run} className="w-full">
      <Button type="submit" disabled={pending} aria-label={`Run ${label}`}>
        Run
      </Button>
      <span role="status" className="ml-2 text-sm">
        {pending ? "Loading…" : null}
      </span>
      {state.status === "failed" ? (
        <span className="text-destructive mt-2 block text-sm">
          {state.error}
        </span>
      ) : null}
      {state.status === "done" && state.message ? (
        <span className="mt-2 block text-sm text-green-700 dark:text-green-400">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

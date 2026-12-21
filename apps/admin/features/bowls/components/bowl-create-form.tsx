"use client";

import { bowlProjectionName } from "@redshirt-sports/db/bowl-projections";
import { Button } from "@redshirt-sports/ui/components/button";
import { Label } from "@redshirt-sports/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import { toast } from "@redshirt-sports/ui/components/toast";
import { whenSelected } from "@redshirt-sports/ui/lib/utils";
import { IconPlus } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Picker } from "@/components/searchable-picker";
import { createBowlProjectionAction } from "@/features/bowls/bowls-actions";

type ProjectionOption = {
  id: string;
  kind: "projection" | "official";
  weekNumber: number | null;
  authorSanityId: string | null;
  byline: string;
};

const NO_COPY = "none";

/** Starts a writer's projection for a week, or (admins) the official lineup. */
export function BowlCreateForm({
  year,
  seasonId,
  weeks,
  authors,
  defaultAuthorId,
  canMakeOfficial,
  projections,
}: {
  year: number;
  seasonId: string;
  weeks: { id: string; number: number }[];
  authors: { id: string; name: string }[];
  defaultAuthorId: string | null;
  canMakeOfficial: boolean;
  projections: ProjectionOption[];
}) {
  const router = useRouter();
  const id = useId();
  const [pending, startPending] = useTransition();
  const [kind, setKind] = useState<"projection" | "official">("projection");
  const [authorId, setAuthorId] = useState<string | null>(defaultAuthorId);
  const mine = projections.filter(
    (projection) =>
      projection.kind === "projection" &&
      projection.authorSanityId === authorId,
  );
  const taken = new Set(mine.map((projection) => projection.weekNumber));
  const openWeeks = weeks.filter((week) => !taken.has(week.number));
  const [weekId, setWeekId] = useState("");
  const chosenWeek = weekId || openWeeks.at(-1)?.id || "";
  const hasOfficial = projections.some(
    (projection) => projection.kind === "official",
  );

  // This writer's newest projection first: the usual starting point.
  const copyChoices = [...projections].sort(
    (a, b) =>
      Number(b.authorSanityId === authorId) -
        Number(a.authorSanityId === authorId) ||
      (b.weekNumber ?? 99) - (a.weekNumber ?? 99),
  );
  const [copyFrom, setCopyFrom] = useState<string | null>(null);
  const copyValue = copyFrom ?? mine.at(0)?.id ?? NO_COPY;

  const canCreate =
    kind === "official"
      ? canMakeOfficial && !hasOfficial
      : authorId !== null && chosenWeek !== "";

  function create() {
    startPending(async () => {
      const result = await createBowlProjectionAction({
        seasonId,
        kind,
        weekId: kind === "projection" ? chosenWeek : null,
        authorSanityId: kind === "projection" ? authorId : null,
        copyFrom: copyValue === NO_COPY ? null : copyValue,
      });
      if (!result.ok || !result.projectionId) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.push(`/bowls/${result.projectionId}`);
    });
  }

  return (
    <div className="flex flex-wrap items-end gap-4 rounded-xl border p-4">
      {canMakeOfficial ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-kind`}>{year} bowls</Label>
          <Select
            value={kind}
            onValueChange={whenSelected((value: string) =>
              setKind(value as typeof kind),
            )}
          >
            <SelectTrigger id={`${id}-kind`} className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="projection">Weekly projection</SelectItem>
              <SelectItem value="official" disabled={hasOfficial}>
                {hasOfficial
                  ? "Official lineup (already started)"
                  : "Official lineup"}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {kind === "projection" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Byline</span>
            <Picker
              label="Byline"
              className="w-56"
              value={authorId}
              options={authors.map((author) => ({
                value: author.id,
                label: author.name,
              }))}
              placeholder="Pick a writer"
              onChange={(next) => {
                setAuthorId(next);
                setWeekId("");
                setCopyFrom(null);
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-week`}>After week</Label>
            <Select value={chosenWeek} onValueChange={whenSelected(setWeekId)}>
              <SelectTrigger id={`${id}-week`} className="w-32">
                <SelectValue placeholder="No open week" />
              </SelectTrigger>
              <SelectContent>
                {openWeeks.map((week) => (
                  <SelectItem key={week.id} value={week.id}>
                    Week {week.number}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-copy`}>Start from</Label>
        <Select value={copyValue} onValueChange={setCopyFrom}>
          <SelectTrigger id={`${id}-copy`} className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_COPY}>Empty bowls</SelectItem>
            {copyChoices.map((projection) => (
              <SelectItem key={projection.id} value={projection.id}>
                {bowlProjectionName(projection)}
                {projection.kind === "projection"
                  ? ` · ${projection.byline}`
                  : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Button onClick={create} disabled={pending || !canCreate}>
        <IconPlus />
        {pending ? "Creating…" : "Create projection"}
      </Button>
    </div>
  );
}

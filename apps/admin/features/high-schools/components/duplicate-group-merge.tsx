"use client";

import type { HighSchoolDuplicateGroup } from "@redshirt-sports/db/queries";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@redshirt-sports/ui/components/alert-dialog";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import { Checkbox } from "@redshirt-sports/ui/components/checkbox";
import {
  ChoiceCard,
  RadioGroup,
} from "@redshirt-sports/ui/components/radio-group";
import { toast } from "@redshirt-sports/ui/components/toast";
import Link from "next/link";
import { useId, useState, useTransition } from "react";

import { mergeHighSchoolsAction } from "@/features/high-schools/high-schools-actions";
import { placeOf, plural } from "@/features/high-schools/high-schools-format";

/**
 * One group of likely duplicates: choose the school to keep and which of the
 * others fold into it, then confirm.
 */
export function DuplicateGroupMerge({
  group,
  base,
}: {
  group: HighSchoolDuplicateGroup;
  base: string;
}) {
  const headingId = useId();
  const keepLabelId = useId();
  const [pending, startTransition] = useTransition();
  const [keepId, setKeepId] = useState(group.schools[0]!.id);
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  const [confirming, setConfirming] = useState(false);

  const keep = group.schools.find((school) => school.id === keepId)!;
  const others = group.schools.filter((school) => school.id !== keepId);
  const merging = others.filter((school) => !excluded.has(school.id));
  const moving = merging.reduce((sum, school) => sum + school.players, 0);

  const merge = () =>
    startTransition(async () => {
      const result = await mergeHighSchoolsAction({
        intoId: keepId,
        fromIds: merging.map((school) => school.id),
      });
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    });

  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-4 rounded-xl border p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className="font-semibold">
          {keep.name}
        </h2>
        <Badge variant="outline">
          {group.match === "same" ? "Same name" : "Similar names"}
        </Badge>
      </div>

      <div className="flex flex-col gap-2">
        <p id={keepLabelId} className="text-sm font-medium">
          School to keep
        </p>
        <RadioGroup
          aria-labelledby={keepLabelId}
          className="grid gap-2 sm:grid-cols-2"
          value={String(keepId)}
          onValueChange={(value) => {
            if (value) setKeepId(Number(value));
          }}
        >
          {group.schools.map((school) => (
            <ChoiceCard
              key={school.id}
              value={String(school.id)}
              label={school.name}
              description={[
                placeOf(school) || "No city or state",
                plural(school.players, "player"),
              ].join(" · ")}
            />
          ))}
        </RadioGroup>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          Merge into {keep.name}
        </legend>
        {others.map((school) => (
          <label
            key={school.id}
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            <Checkbox
              checked={!excluded.has(school.id)}
              onCheckedChange={(checked) => {
                const next = new Set(excluded);
                if (checked === true) next.delete(school.id);
                else next.add(school.id);
                setExcluded(next);
              }}
            />
            <span>{school.name}</span>
            <span className="text-muted-foreground">
              {[placeOf(school), plural(school.players, "player")]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="destructive"
          disabled={pending || merging.length === 0}
          onClick={() => setConfirming(true)}
        >
          Merge {plural(merging.length, "school")} into {keep.name}
        </Button>
        <Link
          href={`${base}/high-schools?q=${encodeURIComponent(keep.name)}`}
          className="text-muted-foreground text-sm underline underline-offset-4"
        >
          See them in the list
        </Link>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Merge into {keep.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {merging.map((school) => school.name).join(", ")} come
              {merging.length === 1 ? "s" : ""} off the list.{" "}
              {moving === 0
                ? "No players need to move. "
                : `${plural(moving, "player")} ${moving === 1 ? "moves" : "move"} to ${keep.name} and ${moving === 1 ? "takes" : "take"} its name; push to publish. `}
              This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose>Cancel</AlertDialogClose>
            <AlertDialogClose
              variant="destructive"
              disabled={pending}
              onClick={merge}
            >
              Merge
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

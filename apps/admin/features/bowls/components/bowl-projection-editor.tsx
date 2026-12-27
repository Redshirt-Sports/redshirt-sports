"use client";

import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { Label } from "@redshirt-sports/ui/components/label";
import { toast } from "@redshirt-sports/ui/components/toast";
import { IconCopy, IconExternalLink, IconTrash } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import {
  Picker,
  type PickerOption,
  useAction,
} from "@/components/searchable-picker";
import {
  deleteBowlProjectionAction,
  saveBowlDetailsAction,
  saveBowlPickAction,
  setBowlStatusAction,
} from "@/features/bowls/bowls-actions";

type SidePick = { schoolId: string | null; replacesSchoolId: string | null };

export type BowlEditorRow = {
  seasonGameId: string;
  name: string;
  when: string;
  tieIns: string[];
  a: SidePick;
  b: SidePick;
};

export type BowlEditorSchool = {
  id: string;
  name: string | null;
  shortName: string | null;
  conference: string | null;
};

function SideCell({
  projectionId,
  row,
  side,
  options,
  disabled,
}: {
  projectionId: string;
  row: BowlEditorRow;
  side: "a" | "b";
  options: PickerOption[];
  disabled: boolean;
}) {
  const { pending, run } = useAction();
  // Show the new pick while it saves, not the old one until the refresh.
  const [draft, setDraft] = useState<SidePick | null>(null);
  const pick = pending && draft ? draft : row[side];
  const team = `${row.name} team ${side === "a" ? 1 : 2}`;

  function save(next: SidePick) {
    setDraft(next);
    run(
      () =>
        saveBowlPickAction({
          projectionId,
          seasonGameId: row.seasonGameId,
          side,
          schoolId: next.schoolId,
          replacesSchoolId: next.replacesSchoolId,
        }),
      true,
    );
  }

  return (
    <td className="py-1.5 pr-3 align-top" aria-busy={pending}>
      <div className="flex flex-col gap-1">
        <Picker
          label={team}
          className="w-full justify-between"
          value={pick.schoolId}
          options={options}
          placeholder="Pick a team"
          emptyLabel="Clear"
          // Not disabled while saving: that would drop focus mid-entry.
          disabled={disabled}
          onChange={(schoolId) =>
            save({
              schoolId,
              // A different team is a new pick, not the same replacement.
              replacesSchoolId: null,
            })
          }
        />
        {/* Always there, so picking a team doesn't grow the row and push
            every bowl below it down. */}
        <Picker
          label={`Team ${team} replaced`}
          className="h-7 w-full justify-between text-xs"
          value={pick.replacesSchoolId}
          options={options.filter((option) => option.value !== pick.schoolId)}
          placeholder="Replaces a team that declined…"
          emptyLabel="Replaces no one"
          disabled={disabled || !pick.schoolId}
          onChange={(replacesSchoolId) =>
            save({ schoolId: pick.schoolId, replacesSchoolId })
          }
        />
      </div>
    </td>
  );
}

/** One projection's picks, status and details. */
export function BowlProjectionEditor({
  projection,
  canEdit,
  publicUrl,
  rows,
  schools,
}: {
  projection: {
    id: string;
    status: "draft" | "published";
    articleUrl: string | null;
    publicNote: string | null;
  };
  canEdit: boolean;
  publicUrl: string;
  rows: BowlEditorRow[];
  schools: BowlEditorSchool[];
}) {
  const id = useId();
  const router = useRouter();
  const { pending, run } = useAction();
  const [articleUrl, setArticleUrl] = useState(projection.articleUrl ?? "");
  const [publicNote, setPublicNote] = useState(projection.publicNote ?? "");
  const published = projection.status === "published";
  const options = schools.map((school) => ({
    value: school.id,
    label: school.shortName ?? school.name ?? "School",
    hint: school.conference,
  }));
  const filled = rows.reduce(
    (total, row) => total + Number(!!row.a.schoolId) + Number(!!row.b.schoolId),
    0,
  );

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant={published ? "default" : "secondary"}>
            {projection.status}
          </Badge>
          {canEdit ? (
            <Button
              disabled={pending}
              variant={published ? "outline" : "default"}
              onClick={() =>
                run(() =>
                  setBowlStatusAction({
                    projectionId: projection.id,
                    status: published ? "draft" : "published",
                  }),
                )
              }
            >
              {published ? "Unpublish" : "Publish"}
            </Button>
          ) : null}
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(projection.id);
              toast.success("Embed ID copied");
            }}
          >
            <IconCopy />
            Copy embed ID
          </Button>
          {published ? (
            <Button
              variant="ghost"
              render={<a href={publicUrl} target="_blank" rel="noreferrer" />}
            >
              <IconExternalLink />
              View on site
            </Button>
          ) : canEdit ? (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={pending}
              onClick={() => {
                if (!window.confirm("Delete this draft projection?")) return;
                run(async () => {
                  const result = await deleteBowlProjectionAction(
                    projection.id,
                  );
                  if (result.ok) router.push("/bowls");
                  return result;
                });
              }}
            >
              <IconTrash />
              Delete draft
            </Button>
          ) : null}
          <span className="text-muted-foreground text-sm">
            {filled} of {rows.length * 2} spots filled
          </span>
          {canEdit ? null : (
            <span className="text-muted-foreground text-sm">
              · View only: this projection isn't yours.
            </span>
          )}
        </div>
        <div className="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-article`}>Article link</Label>
            <Input
              id={`${id}-article`}
              placeholder="https://www.redshirtsports.com/…"
              value={articleUrl}
              disabled={!canEdit}
              onChange={(event) => setArticleUrl(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-note`}>Public note</Label>
            <Input
              id={`${id}-note`}
              placeholder="Shown under the title, e.g. what changed after opt-outs"
              value={publicNote}
              disabled={!canEdit}
              onChange={(event) => setPublicNote(event.target.value)}
            />
          </div>
          <Button
            variant="outline"
            disabled={pending || !canEdit}
            onClick={() =>
              run(() =>
                saveBowlDetailsAction({
                  projectionId: projection.id,
                  articleUrl,
                  publicNote,
                }),
              )
            }
          >
            Save details
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Matchups</h2>
        <p className="text-muted-foreground text-sm">
          Changes save as you pick. Putting a team that's already in another
          bowl here swaps the two. When a team declines its bid, pick the team
          that took the spot and set "Replaces" to the one that declined.
        </p>
        <div className="overflow-x-auto">
          {/* Fixed columns: a longer team name mustn't resize every row. */}
          <table className="w-full min-w-[44rem] table-fixed text-left">
            <colgroup>
              <col className="w-64" />
              <col />
              <col />
            </colgroup>
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="py-1 pr-3 font-medium">Bowl</th>
                <th className="py-1 pr-3 font-medium">Team</th>
                <th className="py-1 font-medium">Team</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                // Keyed by bowl alone: a save mustn't remount the row and
                // drop focus from the picker just used.
                <tr key={row.seasonGameId} className="border-b last:border-0">
                  <td className="py-1.5 pr-3 align-top text-sm">
                    <span className="block font-medium">{row.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {row.when}
                      {row.tieIns.length > 0
                        ? ` · ${row.tieIns.join(" vs. ")}`
                        : ""}
                    </span>
                  </td>
                  {(["a", "b"] as const).map((side) => (
                    <SideCell
                      key={side}
                      projectionId={projection.id}
                      row={row}
                      side={side}
                      options={options}
                      disabled={!canEdit}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

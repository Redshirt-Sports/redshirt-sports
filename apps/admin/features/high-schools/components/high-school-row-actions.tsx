"use client";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@redshirt-sports/ui/components/alert-dialog";
import { Button } from "@redshirt-sports/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@redshirt-sports/ui/components/dialog";
import { SearchPicker } from "@redshirt-sports/ui/components/search-picker";
import { toast } from "@redshirt-sports/ui/components/toast";
import { useState, useTransition } from "react";

import {
  type HighSchoolDraft,
  HighSchoolFields,
} from "@/features/high-schools/components/add-high-school-form";
import {
  findHighSchools,
  mergeHighSchoolsAction,
  saveHighSchool,
} from "@/features/high-schools/high-schools-actions";
import { placeOf, plural } from "@/features/high-schools/high-schools-format";

type Found = Awaited<ReturnType<typeof findHighSchools>>[number];

interface RowSchool {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
  players: number;
}

/**
 * Edit a school's name or place, or fold it into another school. A rename or
 * merge changes the name on every linked player, so they wait for the push.
 */
export function HighSchoolRowActions({ school }: { school: RowSchool }) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<HighSchoolDraft | null>(null);
  const [merging, setMerging] = useState(false);
  const [keep, setKeep] = useState<Found | null>(null);

  const run = (
    action: () => Promise<{ ok: boolean; message: string }>,
    done?: () => void,
  ) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(result.message);
        done?.();
      } else {
        toast.error(result.message);
      }
    });

  return (
    <div className="flex justify-end gap-1">
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Edit ${school.name}`}
        onClick={() =>
          setEditing({
            name: school.name,
            city: school.city ?? "",
            state: school.state ?? "",
          })
        }
      >
        Edit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`Merge ${school.name} into another school`}
        onClick={() => {
          setKeep(null);
          setMerging(true);
        }}
      >
        Merge…
      </Button>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {school.name}</DialogTitle>
            <DialogDescription>
              {school.players > 0
                ? `A new name or place reaches ${plural(school.players, "player")}; push to publish.`
                : "No players link to this school yet."}
            </DialogDescription>
          </DialogHeader>
          {editing ? (
            <form
              id={`edit-high-school-${school.id}`}
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                run(
                  () => saveHighSchool({ id: school.id, school: editing }),
                  () => setEditing(null),
                );
              }}
            >
              <HighSchoolFields value={editing} onChange={setEditing} />
            </form>
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={`edit-high-school-${school.id}`}
              disabled={pending || !editing?.name.trim()}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={merging} onOpenChange={setMerging}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Merge {school.name}</AlertDialogTitle>
            <AlertDialogDescription>
              Pick the school to keep. {plural(school.players, "player")} move
              {school.players === 1 ? "s" : ""} to it and take its name, and{" "}
              {school.name} comes off the list. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <SearchPicker<Found>
            label="Keep"
            valueLabel={
              keep
                ? `${keep.name}${placeOf(keep) ? ` (${placeOf(keep)})` : ""}`
                : ""
            }
            selectedKey={keep ? String(keep.id) : null}
            placeholder="Pick the school to keep"
            searchLabel="Search high schools"
            className="w-full"
            load={async (text) =>
              (await findHighSchools(text)).filter(
                (found) => found.id !== school.id,
              )
            }
            itemKey={(found) => String(found.id)}
            itemLabel={(found) => found.name}
            renderItem={(found) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{found.name}</span>
                <span className="text-muted-foreground truncate text-xs">
                  {[placeOf(found), plural(found.players, "player")]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            )}
            onPick={setKeep}
          />
          <AlertDialogFooter>
            <AlertDialogClose>Cancel</AlertDialogClose>
            <AlertDialogClose
              variant="destructive"
              disabled={!keep || pending}
              onClick={() => {
                if (!keep) return;
                const intoId = keep.id;
                run(() =>
                  mergeHighSchoolsAction({ intoId, fromIds: [school.id] }),
                );
              }}
            >
              Merge
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

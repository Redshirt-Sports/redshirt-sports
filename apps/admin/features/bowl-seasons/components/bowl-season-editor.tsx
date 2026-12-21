"use client";

import {
  BOWL_PLAYOFF_ROUNDS,
  type BowlPlayoffRound,
  bowlPlayoffLabel,
  isBowlPlayoffRound,
} from "@redshirt-sports/db/bowl-projections";
import { Button } from "@redshirt-sports/ui/components/button";
import { Checkbox } from "@redshirt-sports/ui/components/checkbox";
import { DateTimePicker } from "@redshirt-sports/ui/components/date-time-picker";
import { Input } from "@redshirt-sports/ui/components/input";
import { Label } from "@redshirt-sports/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import { whenSelected } from "@redshirt-sports/ui/lib/utils";
import { IconDownload, IconTrash } from "@tabler/icons-react";
import { useId, useState } from "react";

import { useAction } from "@/components/searchable-picker";
import {
  addBowlsFromSanityAction,
  removeBowlSeasonGameAction,
  saveBowlSeasonGameAction,
} from "@/features/bowl-seasons/bowl-seasons-actions";

export type BowlSeasonRow = {
  id: string;
  name: string;
  shortName: string;
  siteLabel: string | null;
  /** Eastern `datetime-local` value. */
  kickoffAt: string | null;
  kickoffTimeTba: boolean;
  tieIns: string[];
  playoffRound: BowlPlayoffRound | null;
};

const NOT_PLAYOFF = "none";
const ROUND_ITEMS = [
  { value: NOT_PLAYOFF, label: "Not a playoff game" },
  ...BOWL_PLAYOFF_ROUNDS.map((value) => ({
    value,
    label: bowlPlayoffLabel(value),
  })),
];

function BowlRow({ year, row }: { year: number; row: BowlSeasonRow }) {
  const { pending, run } = useAction();
  const tbaId = useId();
  const [name, setName] = useState(row.name);
  const [shortName, setShortName] = useState(row.shortName);
  const [site, setSite] = useState(row.siteLabel ?? "");
  const [kickoff, setKickoff] = useState(row.kickoffAt ?? "");
  const [timeTba, setTimeTba] = useState(row.kickoffTimeTba);
  const [round, setRound] = useState(row.playoffRound);

  return (
    <tr className="border-b align-top last:border-0" aria-busy={pending}>
      <td className="py-2 pr-3">
        <div className="flex flex-col gap-1">
          <Input
            aria-label={`${row.shortName} name`}
            className="h-8 w-64"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            aria-label={`${row.shortName} short name`}
            className="h-8 w-40"
            value={shortName}
            onChange={(event) => setShortName(event.target.value)}
          />
          {row.tieIns.length > 0 ? (
            <span className="text-muted-foreground text-xs">
              Tie-ins: {row.tieIns.join(", ")}
            </span>
          ) : null}
        </div>
      </td>
      <td className="w-2/5 py-2 pr-3">
        <Input
          aria-label={`${row.shortName} site`}
          className="h-8 w-full min-w-56"
          placeholder="Stadium, city"
          value={site}
          onChange={(event) => setSite(event.target.value)}
        />
      </td>
      <td className="py-2 pr-3">
        <div className="flex flex-col gap-1.5">
          <DateTimePicker
            value={kickoff || null}
            onChange={(next) => setKickoff(next ?? "")}
            defaultTime="12:00"
            dateLabel={`${row.shortName} date`}
            timeLabel={`${row.shortName} kickoff time`}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id={tbaId}
              checked={timeTba}
              onCheckedChange={(on) => setTimeTba(on === true)}
            />
            <Label htmlFor={tbaId} className="text-xs font-normal">
              Time TBA
            </Label>
          </div>
        </div>
      </td>
      <td className="py-2 pr-3">
        <Select
          items={ROUND_ITEMS}
          value={round ?? NOT_PLAYOFF}
          onValueChange={whenSelected((value: string) =>
            setRound(isBowlPlayoffRound(value) ? value : null),
          )}
        >
          <SelectTrigger
            aria-label={`${row.shortName} playoff round`}
            className="h-8 w-48"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROUND_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className="py-2">
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(() =>
                saveBowlSeasonGameAction({
                  id: row.id,
                  year,
                  name,
                  shortName,
                  siteLabel: site || null,
                  kickoffAt: kickoff || null,
                  kickoffTimeTba: timeTba,
                  playoffRound: round,
                }),
              )
            }
          >
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            aria-label={`Remove ${row.shortName}`}
            disabled={pending}
            onClick={() => {
              if (
                !window.confirm(
                  `Remove the ${row.name} from ${year}? Every draft's picks for it go too.`,
                )
              ) {
                return;
              }
              run(() => removeBowlSeasonGameAction({ id: row.id, year }));
            }}
          >
            <IconTrash />
          </Button>
        </div>
      </td>
    </tr>
  );
}

/** A season's bowls: add from Sanity, then set dates and sites. */
export function BowlSeasonEditor({
  year,
  rows,
}: {
  year: number;
  rows: BowlSeasonRow[];
}) {
  const { pending, run } = useAction();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={pending}
          onClick={() => run(() => addBowlsFromSanityAction(year))}
        >
          <IconDownload />
          {pending ? "Adding…" : "Add bowls from Sanity"}
        </Button>
        <span className="text-muted-foreground text-sm">
          {rows.length} bowl{rows.length === 1 ? "" : "s"}, in kickoff order.
          Adds only bowls not on the list; retired bowls are skipped.
        </span>
      </div>
      {rows.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-muted-foreground text-xs">
              <tr>
                <th className="py-1 pr-3 font-medium">Name, short name</th>
                <th className="py-1 pr-3 font-medium">Site</th>
                <th className="py-1 pr-3 font-medium">Kickoff (ET)</th>
                <th className="py-1 pr-3 font-medium">Playoff</th>
                <th className="py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <BowlRow
                  key={`${row.id}:${row.name}:${row.kickoffAt}:${row.playoffRound}`}
                  year={year}
                  row={row}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { NativeSelect } from "@redshirt-sports/ui/components/native-select";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { type ReactNode, useActionState, useEffect, useRef } from "react";

import { SchoolLogo } from "@/features/fantasy/components/school-logo";
import {
  createLeagueAction,
  joinLeagueAction,
  lockLeagueAction,
  saveLineupAction,
} from "@/features/fantasy/fantasy-actions";
import {
  type FantasyFormState,
  IDLE,
  SCORING_LABELS,
} from "@/features/fantasy/fantasy-format";

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

/** The result line: always in the layout, so a message never moves the form. */
export function Status({ state }: { state: FantasyFormState }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.status !== "idle") ref.current?.focus();
  }, [state]);
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role={state.status === "error" ? "alert" : "status"}
      className={cn(
        "min-h-5 text-sm outline-none",
        state.status === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {state.status === "idle" ? "" : state.message}
    </p>
  );
}

export function CreateLeagueForm() {
  const [state, action, pending] = useActionState(createLeagueAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="League name" htmlFor="create-name">
        <Input
          id="create-name"
          name="name"
          required
          minLength={3}
          maxLength={60}
        />
      </Field>
      <Field label="Your team name" htmlFor="create-team">
        <Input
          id="create-team"
          name="teamName"
          required
          minLength={2}
          maxLength={40}
        />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Teams" htmlFor="create-count">
          <NativeSelect
            id="create-count"
            name="teamCount"
            defaultValue="10"
            className="w-full"
          >
            {Array.from({ length: 11 }, (_, index) => index + 4).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Scoring" htmlFor="create-scoring">
          <NativeSelect
            id="create-scoring"
            name="scoringPreset"
            defaultValue="half-ppr"
            className="w-full"
          >
            {Object.entries(SCORING_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Playoffs" htmlFor="create-playoffs">
          <NativeSelect
            id="create-playoffs"
            name="playoffTeams"
            defaultValue="4"
            className="w-full"
          >
            <option value="0">None</option>
            <option value="4">4 teams</option>
            <option value="6">6 teams</option>
          </NativeSelect>
        </Field>
      </div>
      <Status state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Creating…" : "Create league"}
      </Button>
    </form>
  );
}

export function JoinLeagueForm() {
  const [state, action, pending] = useActionState(joinLeagueAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Invite code" htmlFor="join-code">
        <Input
          id="join-code"
          name="inviteCode"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="font-mono uppercase tracking-widest"
        />
      </Field>
      <Field label="Your team name" htmlFor="join-team">
        <Input
          id="join-team"
          name="teamName"
          required
          minLength={2}
          maxLength={40}
        />
      </Field>
      <Status state={state} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Joining…" : "Join league"}
      </Button>
    </form>
  );
}

export function LockLeagueForm({
  leagueId,
  disabled,
}: {
  leagueId: string;
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState(lockLeagueAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="leagueId" value={leagueId} />
      <Button
        type="submit"
        variant="outline"
        disabled={disabled || pending}
        className="self-start"
      >
        {pending ? "Locking…" : "Close sign-ups and set the schedule"}
      </Button>
      <Status state={state} />
    </form>
  );
}

export type LineupRow = {
  athleteId: string;
  name: string;
  position: string;
  school: string | null;
  schoolLogo: string | null;
  schoolLogoDark: string | null;
  slot: string;
  slots: string[];
  matchup: string;
  locked: boolean;
  points: number | null;
};

export function LineupForm({
  teamId,
  fantasyWeekId,
  rows,
  editable,
}: {
  teamId: string;
  fantasyWeekId: string;
  rows: LineupRow[];
  editable: boolean;
}) {
  const [state, action, pending] = useActionState(saveLineupAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="teamId" value={teamId} />
      <input type="hidden" name="fantasyWeekId" value={fantasyWeekId} />
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="w-32 px-3 py-2 font-medium">Slot</th>
              <th className="px-3 py-2 font-medium">Player</th>
              <th className="px-3 py-2 font-medium">Game</th>
              <th className="w-20 px-3 py-2 text-right font-medium">Pts</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const fixed = row.locked || !editable;
              return (
                <tr key={row.athleteId} className="h-12 border-t">
                  <td className="px-3 py-1.5">
                    {fixed ? (
                      <input
                        type="hidden"
                        name={`slot:${row.athleteId}`}
                        value={row.slot}
                      />
                    ) : null}
                    <NativeSelect
                      aria-label={`Slot for ${row.name}`}
                      name={fixed ? undefined : `slot:${row.athleteId}`}
                      defaultValue={row.slot}
                      disabled={fixed}
                      size="sm"
                    >
                      {row.slots.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot === "BENCH" ? "Bench" : slot}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-2">
                      <SchoolLogo
                        logo={row.schoolLogo}
                        logoDark={row.schoolLogoDark}
                        school={row.school}
                      />
                      <span>
                        <span className="font-medium">{row.name}</span>{" "}
                        <span className="text-muted-foreground">
                          {row.position}
                          {row.school ? ` · ${row.school}` : ""}
                        </span>
                      </span>
                    </span>
                  </td>
                  <td className="text-muted-foreground px-3 py-1.5">
                    {row.matchup}
                    {row.locked ? " · locked" : ""}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {row.points == null ? "–" : row.points.toFixed(1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={!editable || pending}>
          {pending ? "Saving…" : "Save lineup"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}

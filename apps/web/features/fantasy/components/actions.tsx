"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { useRouter } from "next/navigation";
import {
  type ComponentProps,
  type ReactNode,
  useActionState,
  useEffect,
  useState,
} from "react";

import { Status } from "@/features/fantasy/components/forms";
import { scheduleDraftAction } from "@/features/fantasy/fantasy-draft-actions";
import { type FantasyFormState, IDLE } from "@/features/fantasy/fantasy-format";

type Action = (
  previous: FantasyFormState,
  formData: FormData,
) => Promise<FantasyFormState>;

/**
 * A server action behind one button, with hidden fields and any controls
 * passed as children. Works before hydration like every fantasy form.
 */
export function ActionForm({
  action,
  fields,
  label,
  pendingLabel,
  variant,
  size = "sm",
  disabled = false,
  children,
  className,
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  pendingLabel: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  disabled?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className={cn("flex flex-col gap-1", className)}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <Button
          type="submit"
          variant={variant}
          size={size}
          disabled={disabled || pending}
        >
          {pending ? pendingLabel : label}
        </Button>
      </div>
      <Status state={state} />
    </form>
  );
}

const clockFormat = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
};

type ClockState = { status: string; currentPick: number };

/**
 * The draft room's clock. It counts down the pick on the clock and polls the
 * draft, refreshing the room when a pick lands or the draft starts or ends.
 */
export function DraftClock({
  leagueId,
  status,
  currentPick,
  deadline,
  startsAt,
}: {
  leagueId: string;
  status: string;
  currentPick: number;
  deadline: string | null;
  startsAt: string | null;
}) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (status === "complete") return;
    const shown: ClockState = { status, currentPick };
    const tick = setInterval(() => setNow(Date.now()), 1000);
    setNow(Date.now());
    const poll = setInterval(
      async () => {
        const response = await fetch(`/api/fantasy/drafts/${leagueId}`, {
          cache: "no-store",
        }).catch(() => null);
        if (!response?.ok) return;
        const latest = (await response.json()) as ClockState;
        if (
          latest.status !== shown.status ||
          latest.currentPick !== shown.currentPick
        ) {
          router.refresh();
        }
      },
      status === "live" ? 3000 : 15000,
    );
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [leagueId, status, currentPick, router]);

  const target = status === "live" ? deadline : startsAt;
  const left = target && now !== null ? new Date(target).getTime() - now : null;
  return (
    <p className="font-mono text-4xl font-bold tabular-nums" aria-live="off">
      {status === "complete"
        ? "Done"
        : left === null
          ? "–:––"
          : clockFormat(left)}
    </p>
  );
}

/** The commissioner picks a start time in their own time zone, or starts now. */
export function ScheduleDraftForm({
  leagueId,
  startsAt,
}: {
  leagueId: string;
  startsAt: string | null;
}) {
  const [state, action, pending] = useActionState(scheduleDraftAction, IDLE);
  const [iso, setIso] = useState(startsAt ?? "");
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="leagueId" value={leagueId} />
      <input type="hidden" name="startsAt" value={iso} />
      <label htmlFor="draft-start" className="text-sm font-medium">
        Draft time
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="draft-start"
          type="datetime-local"
          className="w-auto"
          onChange={(event) => {
            const value = event.currentTarget.value;
            setIso(value ? new Date(value).toISOString() : "");
          }}
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Set draft time"}
        </Button>
        <Button
          type="submit"
          name="startNow"
          value="true"
          variant="outline"
          disabled={pending}
        >
          Start now
        </Button>
      </div>
      <Status state={state} />
    </form>
  );
}

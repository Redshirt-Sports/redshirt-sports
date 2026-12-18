"use client";

import { Button, buttonVariants } from "@redshirt-sports/ui/components/button";
import { Calendar } from "@redshirt-sports/ui/components/calendar";
import { Input } from "@redshirt-sports/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@redshirt-sports/ui/components/popover";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { format } from "date-fns";
import { ChevronDownIcon, XIcon } from "lucide-react";
import { type ComponentProps, type KeyboardEvent, useState } from "react";

/*
 * shadcn's date-and-time picker composition: a Calendar in a Popover for the
 * day and a time Input beside it. The value is a zone-free wall-clock string
 * ("2026-11-28T14:00", the `datetime-local` format), so the caller decides
 * which time zone it means.
 *
 * The time is our own text box, not `<input type="time">`: the browser's box
 * follows each computer's 12/24-hour setting and clips AM/PM at this width,
 * so the same field read differently from one machine to the next. This one
 * always shows a 12-hour time and accepts what people type off a post.
 */

/**
 * What someone typed as a time, as "HH:mm", or null if it isn't one.
 * "2:30 PM", "2:30p", "230pm", "2 pm" and "12am" are 12-hour; without AM or
 * PM it's a 24-hour time ("14:30", "1430", "9:05").
 */
export function parseTime(text: string): string | null {
  const match = text
    .trim()
    .toLowerCase()
    .replace(/[\s.]/g, "")
    .match(/^(\d{1,2})(?::?(\d{2}))?(am?|pm?)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? "0");
  const half = match[3]?.[0];
  if (minute > 59) return null;
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === "p" ? 12 : 0);
  } else if (hour > 23) {
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "14:30" as "2:30 PM". */
export function formatTime(time: string): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const half = hour < 12 ? "AM" : "PM";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${half}`;
}

/**
 * A 12-hour time box. A time is passed up as soon as what's typed reads as
 * one, so saving straight from the box never loses it; on blur or Enter the
 * box tidies to "2:30 PM", or goes back to its time if it isn't one.
 */
function TimeInput({
  time,
  onTime,
  label,
  disabled,
}: {
  /** "HH:mm", or "" when unset. */
  time: string;
  onTime: (time: string) => void;
  label: string;
  disabled?: boolean;
}) {
  // What's being typed; null shows the current time, formatted.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (time ? formatTime(time) : "");
  const invalid = draft !== null && draft.trim() !== "" && !parseTime(draft);

  function type(text: string) {
    setDraft(text);
    const parsed = parseTime(text);
    if (parsed && parsed !== time) onTime(parsed);
  }

  // Tidy up: the last readable time was already passed up.
  const commit = () => setDraft(null);

  return (
    <Input
      type="text"
      inputMode="text"
      autoComplete="off"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder="2:30 PM"
      disabled={disabled}
      value={shown}
      onChange={(event) => type(event.target.value)}
      onBlur={commit}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          setDraft(null);
        }
      }}
      className="w-28 bg-background tabular-nums"
    />
  );
}

function parseDay(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function dayLabel(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return format(new Date(year!, month! - 1, date!), "EEE, MMM d");
}

type DayPopoverProps = {
  day: string | null;
  onPick: (day: string | null) => void;
  label: string;
  disabled?: boolean;
  /** Earliest and latest days that can be picked, "2026-11-28". */
  min?: string;
  max?: string;
  /** Extra props for the trigger, such as `aria-invalid`. */
  triggerProps?: ComponentProps<typeof PopoverTrigger>;
};

function DayPopover({
  day,
  onPick,
  label,
  disabled,
  min,
  max,
  triggerProps,
}: DayPopoverProps) {
  const [open, setOpen] = useState(false);
  const shown = day ? dayLabel(day) : "Pick a date";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        {...triggerProps}
        // The label replaces the button's text, so it repeats the date.
        aria-label={`${label}: ${shown}`}
        disabled={disabled}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "w-36 justify-between font-normal",
          !day && "text-muted-foreground",
          "aria-invalid:border-destructive",
        )}
      >
        {shown}
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent className="w-auto overflow-hidden p-0" align="start">
        <Calendar
          value={day}
          min={min}
          max={max}
          onValueChange={(next) => {
            setOpen(false);
            onPick(typeof next === "string" ? next : null);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function ClearButton({
  label,
  disabled,
  onClear,
}: {
  label: string;
  disabled?: boolean;
  onClear: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Clear ${label.toLowerCase()}`}
      disabled={disabled}
      onClick={onClear}
    >
      <XIcon aria-hidden="true" />
    </Button>
  );
}

type DatePickerProps = {
  /** A calendar day, "2026-11-28". */
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
  /** Show a button that empties the value. */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  /** Earliest and latest days that can be picked, "2026-11-28". */
  min?: string;
  max?: string;
  /** Extra props for the button that opens the calendar, such as `aria-invalid`. */
  triggerProps?: ComponentProps<typeof PopoverTrigger>;
};

/** shadcn's date picker: a Calendar in a Popover. */
export function DatePicker({
  value,
  onChange,
  label = "Date",
  clearable = true,
  disabled,
  className,
  min,
  max,
  triggerProps,
}: DatePickerProps) {
  const day = parseDay(value);
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <DayPopover
        day={day}
        min={min}
        max={max}
        triggerProps={triggerProps}
        // Clicking the picked day again deselects it; a required field keeps it.
        onPick={(next) => (next || clearable ? onChange(next) : undefined)}
        label={label}
        disabled={disabled}
      />
      {clearable && day ? (
        <ClearButton
          label={label}
          disabled={disabled}
          onClear={() => onChange(null)}
        />
      ) : null}
    </div>
  );
}

type DateTimePickerProps = {
  value: string | null;
  onChange: (value: string | null) => void;
  /** Used when a day is picked before a time. */
  defaultTime?: string;
  dateLabel?: string;
  timeLabel?: string;
  /** Show a button that empties the value. */
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
};

export function DateTimePicker({
  value,
  onChange,
  defaultTime = "12:00",
  dateLabel = "Date",
  timeLabel = "Time",
  clearable = true,
  disabled,
  className,
}: DateTimePickerProps) {
  const day = parseDay(value);
  const time = value?.slice(11, 16) || "";

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <DayPopover
        day={day}
        label={dateLabel}
        disabled={disabled}
        onPick={(next) => {
          if (next) onChange(`${next}T${time || defaultTime}`);
          else if (clearable) onChange(null);
        }}
      />
      <TimeInput
        time={time}
        label={timeLabel}
        disabled={disabled || !day}
        onTime={(next) => {
          if (day) onChange(`${day}T${next}`);
        }}
      />
      {clearable && day ? (
        <ClearButton
          label={dateLabel}
          disabled={disabled}
          onClear={() => onChange(null)}
        />
      ) : null}
    </div>
  );
}

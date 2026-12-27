"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@redshirt-sports/ui/components/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@redshirt-sports/ui/components/tooltip";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { Info } from "lucide-react";

import {
  ELIGIBILITY_INFO_LABEL,
  ELIGIBILITY_NOTE,
  eligibilityChoices,
  eligibilitySummary,
  type WireEligibilityCounts,
  yearsLeft,
} from "@/features/portal/components/wire-format";

const count = (value: number) => value.toLocaleString("en-US");

/**
 * An (i) beside a name that opens a short note. Toggleable, so a tap opens it
 * on a touch screen too.
 */
export function InfoTip({ label, note }: { label: string; note: string }) {
  return (
    <Tooltip toggleable>
      <TooltipTrigger
        aria-label={label}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex size-5 items-center justify-center rounded-sm outline-none focus-visible:ring-[3px]"
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-56 normal-case tracking-normal font-normal">
        {note}
      </TooltipContent>
    </Tooltip>
  );
}

/** Where the years come from, beside the filter's name. */
export function EligibilityInfo() {
  return <InfoTip label={ELIGIBILITY_INFO_LABEL} note={ELIGIBILITY_NOTE} />;
}

/**
 * Years of eligibility left, several at once, in one line like the position
 * picker: the trigger sums up the picks ("2, 3 yrs"), and the popup lists
 * each year someone reported with how many did, then the unreported. Where
 * the numbers come from is `EligibilityInfo`, beside the filter's name.
 */
export function EligibilitySelect({
  value,
  counts,
  onChange,
  className,
}: {
  value: number[];
  counts: WireEligibilityCounts;
  onChange: (value: number[]) => void;
  className?: string;
}) {
  return (
    <Select
      multiple
      value={value.map(String)}
      onValueChange={(next: string[]) =>
        onChange(next.map(Number).sort((a, b) => a - b))
      }
    >
      <SelectTrigger
        aria-label="Eligibility left"
        className={cn("font-normal", className)}
      >
        {/* Rendered on the server too, so the trigger isn't blank before hydration. */}
        <SelectValue>{eligibilitySummary(value)}</SelectValue>
      </SelectTrigger>
      <SelectContent className="w-64">
        {eligibilityChoices(counts, value).map(({ years, players }) => (
          <SelectItem key={years} value={String(years)}>
            <span>{yearsLeft(years)}</span>
            <span className="text-muted-foreground tabular ms-auto text-xs">
              {count(players)}
            </span>
          </SelectItem>
        ))}
        {counts.unknown ? (
          <p className="text-muted-foreground mt-1 border-t px-2 pt-2 pb-1 text-xs">
            <span className="tabular">{count(counts.unknown)}</span> haven't
            reported
          </p>
        ) : null}
      </SelectContent>
    </Select>
  );
}

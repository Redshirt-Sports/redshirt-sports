"use client";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxSearch,
  ComboboxTrigger,
} from "@redshirt-sports/ui/components/combobox";
import { toast } from "@redshirt-sports/ui/components/toast";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { IconSelector } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** What every editor action returns: shown as a toast. */
export type ActionResult = { ok: boolean; message: string };

export type PickerOption = {
  value: string;
  label: string;
  hint?: string | null;
};

const CLEAR = "__clear__";
const CUSTOM = "__custom__";

/**
 * Searchable picker. With `allowCustom`, typed text that matches no option
 * can be used as the value.
 */
export function Picker({
  label,
  value,
  options,
  placeholder,
  emptyLabel,
  allowCustom = false,
  disabled,
  className,
  onChange,
}: {
  label: string;
  value: string | null;
  options: PickerOption[];
  placeholder: string;
  /** Adds a first item that clears the value. */
  emptyLabel?: string;
  allowCustom?: boolean;
  disabled?: boolean;
  className?: string;
  onChange: (value: string | null) => void;
}) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [search, setSearch] = useState("");
  const selected = options.find((option) => option.value === value);
  const typed = search.trim();
  const canUseTyped =
    allowCustom &&
    typed !== "" &&
    !options.some(
      (option) => option.label.toLowerCase() === typed.toLowerCase(),
    );

  function pick(next: string | null) {
    const resolved = next === CLEAR ? null : next === CUSTOM ? typed : next;
    if (resolved !== value) onChange(resolved);
  }

  const shown = selected?.label ?? value ?? placeholder;

  return (
    <Combobox
      value={value}
      onValueChange={pick}
      query={search}
      onQueryChange={setSearch}
      onOpenChange={(open) => open && setSearch("")}
      onOpenChangeComplete={(open) => !open && button?.focus()}
      disabled={disabled}
    >
      <ComboboxTrigger
        ref={setButton}
        // The label replaces the button's text, so it repeats the choice.
        aria-label={`${label}: ${shown}`}
        className={cn("w-auto font-normal", className)}
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {shown}
        </span>
        <IconSelector className="text-muted-foreground" />
      </ComboboxTrigger>
      <ComboboxContent anchor={button} className="w-72">
        <ComboboxSearch
          autoFocus
          aria-label={`Search ${label}`}
          placeholder="Search…"
        />
        <ComboboxEmpty>No match.</ComboboxEmpty>
        <ComboboxList>
          {emptyLabel && value ? (
            <ComboboxItem value={CLEAR} label={emptyLabel} indicator={false}>
              <span className="text-muted-foreground">{emptyLabel}</span>
            </ComboboxItem>
          ) : null}
          {canUseTyped ? (
            <ComboboxItem value={CUSTOM} label={typed} indicator={false}>
              Use “{typed}”
            </ComboboxItem>
          ) : null}
          {options.map((option) => (
            <ComboboxItem
              key={option.value}
              value={option.value}
              label={option.label}
              keywords={option.hint ? [option.hint] : undefined}
            >
              <span className="truncate">{option.label}</span>
              {option.hint ? (
                <span className="text-muted-foreground ml-auto text-xs">
                  {option.hint}
                </span>
              ) : null}
            </ComboboxItem>
          ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * Runs an editor action in a transition, toasts its result and refreshes the
 * page. With `quiet`, a plain "Saved" isn't toasted.
 */
export function useAction() {
  const router = useRouter();
  const [pending, startPending] = useTransition();
  function run(action: () => Promise<ActionResult>, quiet = false) {
    startPending(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.message);
      else if (!quiet || result.message !== "Saved")
        toast.success(result.message);
      router.refresh();
    });
  }
  return { pending, run };
}

"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { toast } from "@redshirt-sports/ui/components/toast";
import { useState, useTransition } from "react";

import { createHighSchoolAction } from "@/features/high-schools/high-schools-actions";
import { TextField } from "@/features/portal/components/fields";

export interface HighSchoolDraft {
  name: string;
  city: string;
  state: string;
}

export const BLANK_HIGH_SCHOOL: HighSchoolDraft = {
  name: "",
  city: "",
  state: "",
};

/** Name, city and state, shared by the add form and the edit dialog. */
export function HighSchoolFields({
  value,
  onChange,
}: {
  value: HighSchoolDraft;
  onChange: (value: HighSchoolDraft) => void;
}) {
  return (
    <>
      <TextField
        label="Name"
        required
        className="w-72 max-w-full"
        value={value.name}
        onChange={(name) => onChange({ ...value, name })}
      />
      <TextField
        label="City"
        className="w-44"
        value={value.city}
        onChange={(city) => onChange({ ...value, city })}
      />
      <TextField
        label="State"
        className="w-20"
        maxLength={2}
        value={value.state}
        onChange={(state) => onChange({ ...value, state })}
      />
    </>
  );
}

/** Add a school to the list. What was typed stays when the save is refused. */
export function AddHighSchoolForm() {
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(BLANK_HIGH_SCHOOL);

  return (
    <form
      aria-label="Add a high school"
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await createHighSchoolAction(draft);
          if (result.ok) {
            toast.success(result.message);
            setDraft(BLANK_HIGH_SCHOOL);
          } else {
            toast.error(result.message);
          }
        });
      }}
    >
      <HighSchoolFields value={draft} onChange={setDraft} />
      <Button type="submit" disabled={pending || !draft.name.trim()}>
        Add high school
      </Button>
    </form>
  );
}

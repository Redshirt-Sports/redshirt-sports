import { Card, Select, Stack, Text } from "@sanity/ui";
import { useEffect, useState } from "react";
import {
  type ObjectInputProps,
  type StringInputProps,
  set,
  unset,
  useFormValue,
} from "sanity";

import { env } from "@/env";
import {
  type BowlProjectionOption,
  parseBowlProjections,
  projectionChoices,
} from "@/utils/bowl-projections";

type Loaded =
  | { state: "loading" }
  | { state: "ready"; options: BowlProjectionOption[] }
  | { state: "failed" };

/** One fetch per Studio session; a failure is retried on the next mount. */
let pending: Promise<BowlProjectionOption[]> | null = null;
function loadProjections() {
  pending ??= fetch(
    new URL("/api/v1/bowls/projections", env.SANITY_STUDIO_PRESENTATION_URL),
  )
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(parseBowlProjections)
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

function useProjections(): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let live = true;
    loadProjections().then(
      (options) => live && setLoaded({ state: "ready", options }),
      () => live && setLoaded({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, []);
  return loaded;
}

type EmbedValue = { projectionId?: string; label?: string };

/**
 * The projection to embed, chosen from the site's published projections.
 * If the site can't be reached, falls back to pasting the id ("Copy embed
 * ID" on the projection's admin page).
 */
export function BowlProjectionIdInput(props: StringInputProps) {
  const { value, onChange, elementProps, readOnly } = props;
  const loaded = useProjections();
  const parent = useFormValue(props.path.slice(0, -1)) as
    | EmbedValue
    | undefined;

  if (loaded.state === "failed") {
    return (
      <Stack gap={2}>
        {props.renderDefault(props)}
        <Text muted size={1}>
          Couldn&rsquo;t load published projections from the site. Paste the
          embed ID from the projection&rsquo;s admin page.
        </Text>
      </Stack>
    );
  }

  const choices =
    loaded.state === "ready"
      ? projectionChoices(loaded.options, { id: value, label: parent?.label })
      : [];
  return (
    <Stack gap={2}>
      <Select
        {...elementProps}
        value={value ?? ""}
        disabled={readOnly || loaded.state === "loading"}
        onChange={(event) => {
          const next = event.currentTarget.value;
          onChange(next ? set(next) : unset());
        }}
      >
        <option value="">
          {loaded.state === "loading"
            ? "Loading projections…"
            : "Pick a published projection"}
        </option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </Select>
      {loaded.state === "ready" && loaded.options.length === 0 ? (
        <Card padding={3} radius={2} tone="caution">
          <Text size={1}>
            No published projections yet. Publish one in admin first.
          </Text>
        </Card>
      ) : null}
    </Stack>
  );
}

/**
 * Keeps `label` equal to the picked projection's name, for the block's
 * preview. Only patches when the site lists the projection and the name
 * differs, so a projection that's gone keeps its last name.
 */
export function BowlProjectionEmbedInput(props: ObjectInputProps<EmbedValue>) {
  const { value, onChange } = props;
  const loaded = useProjections();
  const want =
    loaded.state === "ready"
      ? loaded.options.find((option) => option.id === value?.projectionId)
          ?.label
      : undefined;
  const have = value?.label;
  useEffect(() => {
    if (want && want !== have) onChange(set(want, ["label"]));
    if (!value?.projectionId && have) onChange(unset(["label"]));
  }, [want, have, value?.projectionId, onChange]);
  return props.renderDefault(props);
}

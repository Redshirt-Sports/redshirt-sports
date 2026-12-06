/**
 * The bowl projection embed's picker list, from the site's
 * /api/v1/bowls/projections. Pure, so it's tested without a network; the
 * fetch lives in components/bowl-projection-input.
 */

/** A published projection: its id and "2026 · Week 15 projection · Jane Doe". */
export type BowlProjectionOption = { id: string; label: string };

export const PROJECTION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The response's projections, dropping anything malformed. */
export function parseBowlProjections(body: unknown): BowlProjectionOption[] {
  const list =
    body && typeof body === "object"
      ? (body as { projections?: unknown }).projections
      : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (item): item is BowlProjectionOption =>
      !!item &&
      typeof item.id === "string" &&
      PROJECTION_ID_PATTERN.test(item.id) &&
      typeof item.label === "string",
  );
}

/**
 * What the picker lists: every published projection, plus the stored one
 * when it isn't among them (unpublished since, or from another dataset), so
 * the editor sees what's there rather than a blank.
 */
export function projectionChoices(
  options: BowlProjectionOption[],
  current: { id?: string; label?: string },
): BowlProjectionOption[] {
  if (!current.id || options.some((option) => option.id === current.id)) {
    return options;
  }
  return [
    {
      id: current.id,
      label: `${current.label ?? current.id} (not published)`,
    },
    ...options,
  ];
}

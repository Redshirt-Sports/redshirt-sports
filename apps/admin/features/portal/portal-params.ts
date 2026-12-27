/** A player id typed or linked into a URL ("412" or "#412"), or null. */
export function toPlayerId(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw?.trim().replace(/^#/, ""));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** The first value of a search param. */
export const firstParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * The archive URL for a set of filters: the chosen section's path, keeping
 * any other query params, always back on page 1.
 */
export function archiveFilterHref({
  path,
  current,
  storyType,
  sort,
  query,
}: {
  path: string;
  current: string;
  storyType: string;
  sort: string;
  query: string;
}) {
  const params = new URLSearchParams(current);
  const set = (key: string, value: string) =>
    value ? params.set(key, value) : params.delete(key);
  set("type", storyType);
  set("sort", sort === "newest" ? "" : sort);
  set("q", query.trim());
  params.delete("page");
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

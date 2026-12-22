export function socialHandle(url: string) {
  try {
    const { pathname, hostname } = new URL(url);
    const segment = pathname.split("/").filter(Boolean).at(-1);

    if (segment) {
      return segment.startsWith("@") ? segment : `@${segment}`;
    }

    return hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Every Server Action and every page read must check its area itself: hiding
 * a nav link or gating a page doesn't stop someone calling an action directly.
 * This fails if an exported action or query is missing `requireArea`, or
 * checks the wrong area. Feature folders keep them in `<feature>-actions.ts`
 * and `<feature>-queries.ts`.
 */
const FEATURES = path.resolve(__dirname, "../features");
const AREA_BY_FEATURE: Record<string, string> = {
  ballots: "ballots",
  bowls: "bowls",
  brackets: "brackets",
  "high-schools": "portal",
  portal: "portal",
};

const files = readdirSync(FEATURES).flatMap((feature) =>
  readdirSync(path.join(FEATURES, feature))
    .filter(
      (file) =>
        file === `${feature}-actions.ts` || file === `${feature}-queries.ts`,
    )
    .map((file) => path.join(feature, file)),
);

/** Each exported function's name and body, up to the next top-level export. */
function exportedFunctions(source: string) {
  const starts = [...source.matchAll(/^export async function (\w+)/gm)];
  return starts.map((match, index) => ({
    name: match[1]!,
    body: source.slice(match.index, starts[index + 1]?.index ?? source.length),
  }));
}

describe("feature actions and queries check their area", () => {
  it("covers every feature", () => {
    expect(files).toContain("portal/portal-actions.ts");
    expect(files).toContain("portal/portal-queries.ts");
    expect(files.length).toBeGreaterThan(15);
  });

  it.each(files)("%s", (file) => {
    const source = readFileSync(path.join(FEATURES, file), "utf8");
    const area = AREA_BY_FEATURE[file.split("/")[0]!] ?? "admin";
    const unguarded = exportedFunctions(source)
      // `requireArea("portal", "recruiting")` counts: either desk may call it.
      // Admin-only is stricter than any area, so it always counts.
      .filter(
        ({ body }) =>
          !body.includes(`requireArea("${area}"`) &&
          !body.includes('requireArea("admin"'),
      )
      .map(({ name }) => name);
    expect(unguarded).toEqual([]);
  });

  it("keeps reads server-only and actions on the server", () => {
    for (const file of files) {
      const source = readFileSync(path.join(FEATURES, file), "utf8");
      expect(
        source.startsWith(
          file.endsWith("-queries.ts")
            ? 'import "server-only";'
            : '"use server";',
        ),
        file,
      ).toBe(true);
    }
  });
});

describe("pages sit behind their area's layout", () => {
  const dashboard = path.resolve(__dirname, "../app/(dashboard)");
  // The layout checks through `<AreaGate area="…">`, which runs `requireArea`.
  const layoutArea = (dir: string) =>
    readFileSync(path.join(dashboard, dir, "layout.tsx"), "utf8").match(
      /<AreaGate area="(\w+)">/,
    )?.[1];

  it("gates each section", () => {
    expect(layoutArea("(admin)")).toBe("admin");
    expect(layoutArea("portal")).toBe("portal");
    expect(layoutArea("recruiting")).toBe("recruiting");
    expect(layoutArea("ballots")).toBe("ballots");
    expect(layoutArea("brackets")).toBe("brackets");
    expect(layoutArea("bowls")).toBe("bowls");
  });

  it("has nothing but home outside a gated section", () => {
    const entries = readdirSync(dashboard, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(entries).toEqual([
      "(admin)",
      "ballots",
      "bowls",
      "brackets",
      "portal",
      "recruiting",
    ]);
  });
});

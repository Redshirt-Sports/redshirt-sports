import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { defenseExternalId, mapLimit, poolTeams } from "./identity";

describe("stats layer helpers", () => {
  it("keeps only the pool's sides of a game", () => {
    const game = {
      homeExternalId: "155",
      awayExternalId: "2",
      homeLevel: "FCS",
      awayLevel: "FBS",
    };
    expect([...poolTeams(game)]).toEqual(["155"]);
    expect(
      poolTeams({ ...game, homeLevel: null, awayExternalId: null }).size,
    ).toBe(0);
  });

  it("names one defense per team", () => {
    expect(defenseExternalId("155")).toBe("team-155");
  });

  it("caps concurrency and keeps order", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (n) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, n));
      running -= 1;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(peak).toBe(2);
  });
});

/**
 * Supabase bills for bytes leaving the database, and live scoring runs every
 * minute on game days. Stats queries must name their columns.
 */
describe("stats queries name their columns", () => {
  it.each([
    "athletes.ts",
    "draft.ts",
    "feeds.ts",
    "leagues.ts",
    "live.ts",
    "notifications.ts",
    "rosters.ts",
    "season.ts",
    "stats.ts",
    "weeks.ts",
  ])("%s has no whole-row select or returning", (file) => {
    const source = readFileSync(
      fileURLToPath(new URL(file, import.meta.url)),
      "utf8",
    );
    const offenders = source
      .split("\n")
      .map((line, index) => ({ line: line.trim(), number: index + 1 }))
      .filter(({ line }) => /\.(select|returning)\(\s*\)/.test(line))
      .map(({ line, number }) => `${file}:${number} ${line}`);
    expect(offenders).toEqual([]);
  });
});

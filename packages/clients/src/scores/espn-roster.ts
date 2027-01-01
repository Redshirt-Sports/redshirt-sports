import { z } from "zod";

import { type FetchJsonOptions, fetchJson } from "../http";
import type { RosterAthlete, TeamRoster } from "./box-types";

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const SITE_WEB = "https://site.web.api.espn.com/apis/site/v2/sports";

const id = z.union([z.string(), z.number()]).transform(String);
const text = z.string().nullish();

const athleteSchema = z.looseObject({
  id,
  displayName: text,
  fullName: text,
  firstName: text,
  lastName: text,
  jersey: text,
  position: z.looseObject({ abbreviation: text }).nullish(),
  experience: z.looseObject({ abbreviation: text }).nullish(),
  status: z.looseObject({ type: text }).nullish(),
});

const rosterSchema = z.looseObject({
  team: z.looseObject({ id, displayName: text }).optional(),
  athletes: z
    .array(
      z.looseObject({
        position: text,
        items: z.array(z.unknown()).default([]),
      }),
    )
    .default([]),
});

/** ESPN roster groups that mean the athlete can't play right now. */
const OUT_GROUPS = new Set(["injuredReserveOrOut"]);
const SUSPENDED_GROUPS = new Set(["suspended"]);

/** Without a limit ESPN stops at 100 athletes; FCS rosters run past 110. */
export function espnRosterUrl(teamId: string): string {
  return `${SITE}/football/college-football/teams/${encodeURIComponent(teamId)}/roster?limit=500`;
}

export async function fetchEspnRoster(
  teamId: string,
  options: FetchJsonOptions = {},
): Promise<TeamRoster> {
  const url = espnRosterUrl(teamId);
  const payload = await fetchJson(url, {
    fallbackUrl: SITE_WEB + url.slice(SITE.length),
    ...options,
  });
  return parseEspnRoster(payload, teamId);
}

function status(
  group: string | null | undefined,
  type: string | null | undefined,
): RosterAthlete["status"] {
  if (SUSPENDED_GROUPS.has(group ?? "") || type === "suspended")
    return "suspended";
  if (OUT_GROUPS.has(group ?? "") || (type && type !== "active")) return "out";
  return "active";
}

/**
 * Parse an ESPN team roster. Malformed athletes are skipped; an athlete listed
 * in more than one group keeps the first entry.
 */
export function parseEspnRoster(payload: unknown, teamId: string): TeamRoster {
  const roster = rosterSchema.parse(payload);
  const athletes = new Map<string, RosterAthlete>();
  for (const group of roster.athletes) {
    for (const raw of group.items) {
      const parsed = athleteSchema.safeParse(raw);
      if (!parsed.success || athletes.has(parsed.data.id)) continue;
      const athlete = parsed.data;
      const name =
        athlete.fullName?.trim() ||
        athlete.displayName?.trim() ||
        [athlete.firstName, athlete.lastName].filter(Boolean).join(" ").trim();
      if (!name) continue;
      athletes.set(athlete.id, {
        externalId: athlete.id,
        name,
        firstName: athlete.firstName?.trim() || null,
        lastName: athlete.lastName?.trim() || null,
        position: athlete.position?.abbreviation?.trim() || null,
        jersey: athlete.jersey?.trim() || null,
        classYear: athlete.experience?.abbreviation?.trim() || null,
        status: status(group.position, athlete.status?.type),
      });
    }
  }
  return {
    source: "espn",
    teamExternalId: roster.team?.id ?? teamId,
    teamName: roster.team?.displayName?.trim() || null,
    athletes: [...athletes.values()],
  };
}

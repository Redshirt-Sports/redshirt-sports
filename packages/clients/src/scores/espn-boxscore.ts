import { z } from "zod";

import { type FetchJsonOptions, fetchJson } from "../http";
import {
  type BoxScore,
  type BoxScorePlayer,
  emptyPlayerGameStats,
  type PlayerGameStats,
  type TeamDefenseGameStats,
} from "./box-types";

const SITE = "https://site.api.espn.com/apis/site/v2/sports";
const SITE_WEB = "https://site.web.api.espn.com/apis/site/v2/sports";

const id = z.union([z.string(), z.number()]).transform(String);

const athleteLineSchema = z.looseObject({
  athlete: z.looseObject({ id, displayName: z.string().optional() }),
  stats: z.array(z.string()).default([]),
});

const categorySchema = z.looseObject({
  name: z.string(),
  keys: z.array(z.string()).default([]),
  athletes: z.array(athleteLineSchema).default([]),
});

const summarySchema = z.looseObject({
  header: z
    .looseObject({
      id: id.optional(),
      competitions: z
        .array(
          z.looseObject({
            id: id.optional(),
            competitors: z
              .array(
                z.looseObject({
                  score: z.union([z.string(), z.number()]).optional(),
                  team: z.looseObject({ id }),
                }),
              )
              .default([]),
          }),
        )
        .default([]),
    })
    .optional(),
  boxscore: z
    .looseObject({
      players: z
        .array(
          z.looseObject({
            team: z.looseObject({ id }),
            statistics: z.array(categorySchema).default([]),
          }),
        )
        .default([]),
      teams: z
        .array(
          z.looseObject({
            team: z.looseObject({ id }),
            statistics: z
              .array(
                z.looseObject({
                  name: z.string(),
                  displayValue: z.string().optional(),
                }),
              )
              .default([]),
          }),
        )
        .default([]),
    })
    .optional(),
  scoringPlays: z
    .array(
      z.looseObject({
        text: z.string().default(""),
        type: z.looseObject({ abbreviation: z.string().optional() }).optional(),
        team: z.looseObject({ id }).optional(),
      }),
    )
    .default([]),
});

export function espnSummaryUrl(eventId: string): string {
  return `${SITE}/football/college-football/summary?event=${encodeURIComponent(eventId)}`;
}

export async function fetchEspnBoxScore(
  eventId: string,
  options: FetchJsonOptions = {},
): Promise<BoxScore> {
  const url = espnSummaryUrl(eventId);
  const payload = await fetchJson(url, {
    fallbackUrl: SITE_WEB + url.slice(SITE.length),
    ...options,
  });
  return parseEspnBoxScore(payload, eventId);
}

/** "28/53" → [28, 53]; blanks and "--" read as zero. */
function pair(value: string | undefined): [number, number] {
  const [made, attempted] = (value ?? "").split("/");
  return [num(made), num(attempted)];
}

function num(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Reads one athlete's line by ESPN stat key, not by display label. */
function reader(keys: string[], stats: string[]) {
  return (key: string) => {
    const index = keys.indexOf(key);
    return index === -1 ? undefined : stats[index];
  };
}

function applyCategory(
  stats: PlayerGameStats,
  category: string,
  get: (key: string) => string | undefined,
) {
  switch (category) {
    case "passing": {
      const [completions, attempts] = pair(get("completions/passingAttempts"));
      stats.passCompletions += completions;
      stats.passAttempts += attempts;
      stats.passYards += num(get("passingYards"));
      stats.passTouchdowns += num(get("passingTouchdowns"));
      stats.passInterceptions += num(get("interceptions"));
      break;
    }
    case "rushing":
      stats.rushAttempts += num(get("rushingAttempts"));
      stats.rushYards += num(get("rushingYards"));
      stats.rushTouchdowns += num(get("rushingTouchdowns"));
      break;
    case "receiving":
      stats.receptions += num(get("receptions"));
      stats.receivingYards += num(get("receivingYards"));
      stats.receivingTouchdowns += num(get("receivingTouchdowns"));
      break;
    case "fumbles":
      stats.fumbles += num(get("fumbles"));
      stats.fumblesLost += num(get("fumblesLost"));
      break;
    case "kickReturns":
      stats.kickReturnTouchdowns += num(get("kickReturnTouchdowns"));
      break;
    case "puntReturns":
      stats.puntReturnTouchdowns += num(get("puntReturnTouchdowns"));
      break;
    case "kicking": {
      const [fgMade, fgAttempts] = pair(
        get("fieldGoalsMade/fieldGoalAttempts"),
      );
      const [xpMade, xpAttempts] = pair(
        get("extraPointsMade/extraPointAttempts"),
      );
      stats.fieldGoalsMade += fgMade;
      stats.fieldGoalAttempts += fgAttempts;
      stats.extraPointsMade += xpMade;
      stats.extraPointAttempts += xpAttempts;
      break;
    }
  }
}

const normalizeName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const FIELD_GOAL = /^(.+?)\s+(\d+)\s+Yd\s+Field\s+Goal/i;
/** Return and recovery touchdowns belong to the defense / special teams. */
const DST_TOUCHDOWN = /\b(Return|Recovery)\b/i;
const KICK_RETURN = /\b(Kickoff|Punt)\s+Return\b/i;
const BLOCKED = /\bBlocked\b/i;

/**
 * Parse an ESPN game summary into a provider-neutral box score.
 *
 * Field goal distances come from the scoring plays, matched to a kicker on the
 * scoring team by name. Two-point conversions aren't in ESPN's box score and
 * aren't counted.
 */
export function parseEspnBoxScore(payload: unknown, eventId: string): BoxScore {
  const summary = summarySchema.parse(payload);
  const competitors = summary.header?.competitions[0]?.competitors ?? [];

  const players = new Map<string, BoxScorePlayer>();
  const sacksByTeam = new Map<string, number>();

  for (const team of summary.boxscore?.players ?? []) {
    const teamId = team.team.id;
    for (const category of team.statistics) {
      for (const line of category.athletes) {
        const get = reader(category.keys, line.stats);
        if (category.name === "defensive") {
          sacksByTeam.set(
            teamId,
            (sacksByTeam.get(teamId) ?? 0) + num(get("sacks")),
          );
          continue;
        }
        const key = `${teamId}:${line.athlete.id}`;
        let player = players.get(key);
        if (!player) {
          player = {
            externalId: line.athlete.id,
            name: line.athlete.displayName?.trim() || "Unknown",
            teamExternalId: teamId,
            stats: emptyPlayerGameStats(),
          };
          players.set(key, player);
        }
        applyCategory(player.stats, category.name, get);
      }
    }
  }

  const teamStat = (teamId: string, name: string) =>
    num(
      summary.boxscore?.teams
        .find((team) => team.team.id === teamId)
        ?.statistics.find((stat) => stat.name === name)?.displayValue,
    );

  const defenses = new Map<string, TeamDefenseGameStats>(
    competitors.map((competitor) => {
      const teamId = competitor.team.id;
      const opponent = competitors.find((other) => other.team.id !== teamId);
      const opponentId = opponent?.team.id ?? "";
      const allowed =
        opponent?.score === undefined ? Number.NaN : Number(opponent.score);
      return [
        teamId,
        {
          teamExternalId: teamId,
          sacks: sacksByTeam.get(teamId) ?? 0,
          interceptions: teamStat(opponentId, "interceptions"),
          fumblesRecovered: teamStat(opponentId, "fumblesLost"),
          defensiveTouchdowns: 0,
          returnTouchdowns: 0,
          safeties: 0,
          pointsAllowed: Number.isFinite(allowed) ? allowed : null,
        },
      ];
    }),
  );

  for (const play of summary.scoringPlays) {
    const teamId = play.team?.id;
    if (!teamId) continue;
    const kind = play.type?.abbreviation?.toUpperCase();
    const defense = defenses.get(teamId);

    if (kind === "SF" && defense) {
      defense.safeties += 1;
    } else if (kind === "TD" && defense && DST_TOUCHDOWN.test(play.text)) {
      if (KICK_RETURN.test(play.text) && !BLOCKED.test(play.text))
        defense.returnTouchdowns += 1;
      else defense.defensiveTouchdowns += 1;
    } else if (kind === "FG") {
      const match = FIELD_GOAL.exec(play.text);
      if (!match?.[1] || !match[2]) continue;
      const kicker = findKicker(players, teamId, match[1]);
      kicker?.stats.fieldGoalDistances.push(Number(match[2]));
    }
  }

  return {
    source: "espn",
    sourceGameId: summary.header?.id ?? eventId,
    players: [...players.values()],
    defenses: [...defenses.values()],
  };
}

function findKicker(
  players: Map<string, BoxScorePlayer>,
  teamId: string,
  name: string,
): BoxScorePlayer | undefined {
  const kickers = [...players.values()].filter(
    (player) =>
      player.teamExternalId === teamId && player.stats.fieldGoalsMade > 0,
  );
  const wanted = normalizeName(name);
  return (
    kickers.find((kicker) => normalizeName(kicker.name) === wanted) ??
    (kickers.length === 1 ? kickers[0] : undefined)
  );
}

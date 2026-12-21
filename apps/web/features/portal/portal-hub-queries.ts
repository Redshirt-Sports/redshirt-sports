import "server-only";

import {
  PORTAL_SPORT_SLUGS,
  type PortalWireData,
  type PublishedWireRow,
} from "@redshirt-sports/db/portal";

import {
  groupWirePlayers,
  type WireCounts,
} from "@/features/portal/components/wire-format";
import {
  getCachedPortalCycles,
  getPortalWirePage,
} from "@/features/portal/portal-queries";

/** Moves the hub's wire lists across all sports. */
const HUB_LATEST_MOVES = 10;

/** Newest players each sport's tracker tab lists. */
const HUB_SPORT_PLAYERS = 8;

export interface HubSport {
  sport: string;
  cycleYear: number;
  counts: WireCounts;
  /** The sport's most recently active players this cycle, newest first. */
  latest: HubMove[];
}

export interface HubMove {
  sport: string;
  /** The player's latest move this cycle. */
  row: PublishedWireRow;
  /** The cycle's data, for the schools the row names. */
  wire: PortalWireData;
}

/**
 * Each player's latest move from every sport's cycle, newest first. A player
 * who moved twice shows once, at their latest.
 */
export function latestPortalMoves(
  wires: { sport: string; wire: PortalWireData }[],
  limit = HUB_LATEST_MOVES,
): HubMove[] {
  return wires
    .flatMap(({ sport, wire }) =>
      groupWirePlayers(wire.rows).map(({ latest }) => ({
        sport,
        row: latest,
        wire,
      })),
    )
    .sort(
      (a, b) =>
        Date.parse(b.row.occurredAt) - Date.parse(a.row.occurredAt) ||
        b.row.eventId - a.row.eventId,
    )
    .slice(0, limit);
}

/**
 * Everything the hub shows from Postgres: each sport's current cycle counts
 * and the latest moves across them. Reads each tracker's cached first page,
 * so the hub adds no query of its own; a page holds more players than the
 * hub lists.
 */
export async function getPortalHubData() {
  const loaded = await Promise.all(
    PORTAL_SPORT_SLUGS.map(async (sport) => {
      const { current } = await getCachedPortalCycles(sport);
      const wire = await getPortalWirePage(sport, current);
      return wire ? { sport, wire } : null;
    }),
  );
  const wires = loaded.filter((entry) => entry !== null);
  const sports: HubSport[] = wires.map(({ sport, wire }) => ({
    sport,
    cycleYear: wire.cycleYear,
    counts: wire.counts,
    latest: latestPortalMoves([{ sport, wire }], HUB_SPORT_PLAYERS),
  }));
  return { sports, moves: latestPortalMoves(wires) };
}

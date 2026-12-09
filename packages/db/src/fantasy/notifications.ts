import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import {
  fantasyLeaguesTable,
  fantasyNotificationsTable,
  fantasyTeamsTable,
} from "../schema";
import type { Db, Tx } from "./shared";

export type NotificationKind =
  | "trade_offer"
  | "trade_answer"
  | "waiver"
  | "week_result"
  | "draft";

export type NewNotification = {
  /** The team whose manager is told. */
  teamId: string;
  kind: NotificationKind;
  message: string;
  href: string;
};

/**
 * Tell teams' managers about something, in the caller's transaction so a
 * notice exists exactly when the thing it describes does.
 */
export async function notifyTeams(
  tx: Tx | Db,
  leagueId: string,
  notices: readonly NewNotification[],
): Promise<void> {
  if (notices.length === 0) return;
  const teams = await tx
    .select({ id: fantasyTeamsTable.id, userId: fantasyTeamsTable.userId })
    .from(fantasyTeamsTable)
    .where(
      inArray(
        fantasyTeamsTable.id,
        notices.map((notice) => notice.teamId),
      ),
    );
  const ownerOf = new Map(teams.map((team) => [team.id, team.userId]));
  const rows = notices.flatMap((notice) => {
    const userId = ownerOf.get(notice.teamId);
    return userId
      ? [
          {
            userId,
            leagueId,
            kind: notice.kind,
            message: notice.message,
            href: notice.href,
          },
        ]
      : [];
  });
  if (rows.length > 0) await tx.insert(fantasyNotificationsTable).values(rows);
}

export type FantasyNotification = {
  id: string;
  leagueId: string;
  leagueName: string;
  kind: NotificationKind;
  message: string;
  href: string;
  createdAt: Date;
  read: boolean;
};

/** A manager's newest notices across their leagues. */
export async function listNotifications(input: {
  userId: string;
  limit?: number;
}): Promise<FantasyNotification[]> {
  const rows = await db
    .select({
      id: fantasyNotificationsTable.id,
      leagueId: fantasyNotificationsTable.leagueId,
      leagueName: fantasyLeaguesTable.name,
      kind: fantasyNotificationsTable.kind,
      message: fantasyNotificationsTable.message,
      href: fantasyNotificationsTable.href,
      createdAt: fantasyNotificationsTable.createdAt,
      readAt: fantasyNotificationsTable.readAt,
    })
    .from(fantasyNotificationsTable)
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyNotificationsTable.leagueId),
    )
    .where(eq(fantasyNotificationsTable.userId, input.userId))
    .orderBy(desc(fantasyNotificationsTable.createdAt))
    .limit(input.limit ?? 50);
  return rows.map(({ readAt, createdAt, kind, ...row }) => ({
    ...row,
    kind: kind as NotificationKind,
    createdAt: createdAt ?? new Date(0),
    read: readAt !== null,
  }));
}

/** How many notices a manager hasn't read (the partial index answers it). */
export async function countUnreadNotifications(
  userId: string,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(fantasyNotificationsTable)
    .where(
      and(
        eq(fantasyNotificationsTable.userId, userId),
        isNull(fantasyNotificationsTable.readAt),
      ),
    );
  return row?.count ?? 0;
}

/** Mark every unread notice of a manager's as read. */
export async function markNotificationsRead(input: {
  userId: string;
  now: Date;
}): Promise<number> {
  const rows = await db
    .update(fantasyNotificationsTable)
    .set({ readAt: input.now, updatedAt: sql`now()` })
    .where(
      and(
        eq(fantasyNotificationsTable.userId, input.userId),
        isNull(fantasyNotificationsTable.readAt),
      ),
    )
    .returning({ id: fantasyNotificationsTable.id });
  return rows.length;
}

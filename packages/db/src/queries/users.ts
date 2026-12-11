import {
  and,
  asc,
  eq,
  exists,
  ilike,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { primaryDb as db } from "../client";
import { staffRolesTable, usersTable, votersTable } from "../schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A user as Clerk's webhook describes them. Names go on `users`; the voter
 * fields on `voters`; `isAdmin` and `roles` become `staff_roles` rows. A
 * person can be a voter and staff at once.
 */
type ClerkUserFields = {
  id: string;
  firstName: string;
  lastName: string;
  organization?: string | null;
  organizationRole?: string | null;
  /** Omitted keeps the stored value. */
  isAdmin?: boolean;
  isVoter?: boolean;
  /** Limited staff roles from Clerk public metadata; omitted keeps the stored value. */
  roles?: string[];
};

/** The voter profile fields the caller actually sent; omitted ones are kept. */
function voterProfile(user: ClerkUserFields) {
  return {
    ...(user.organization !== undefined && {
      organization: user.organization,
    }),
    ...(user.organizationRole !== undefined && {
      organizationRole: user.organizationRole,
    }),
  };
}

/**
 * Make a user's staff rows match `roles` (and `admin` when `isAdmin`). Rows
 * that already match aren't rewritten. `isAdmin` undefined keeps the admin row
 * as it is.
 */
async function syncStaffRoles(
  tx: Tx,
  userId: string,
  roles: readonly string[],
  isAdmin: boolean | undefined,
) {
  // Admin is `isAdmin`, never a role in the list.
  if (roles.includes("admin")) {
    throw new Error("Pass admin as isAdmin, not as a role.");
  }
  const wanted = [...roles, ...(isAdmin ? ["admin"] : [])];
  await tx
    .delete(staffRolesTable)
    .where(
      and(
        eq(staffRolesTable.userId, userId),
        notInArray(staffRolesTable.role, wanted),
        isAdmin === undefined ? ne(staffRolesTable.role, "admin") : undefined,
      ),
    );
  if (wanted.length > 0) {
    await tx
      .insert(staffRolesTable)
      .values(wanted.map((role) => ({ userId, role })))
      .onConflictDoNothing();
  }
}

/**
 * Insert a user, from Clerk's `user.created` webhook or the first time they
 * do something here. Idempotent: a retried delivery, or a `user.updated` that
 * arrived first, leaves existing rows alone.
 */
export async function createUser(user: ClerkUserFields) {
  await db.transaction(async (tx) => {
    await tx
      .insert(usersTable)
      .values({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
      })
      .onConflictDoNothing({ target: usersTable.id });
    if (user.isVoter) {
      await tx
        .insert(votersTable)
        .values({ userId: user.id, ...voterProfile(user), active: true })
        .onConflictDoNothing({ target: votersTable.userId });
    }
    const roles = [...(user.roles ?? []), ...(user.isAdmin ? ["admin"] : [])];
    if (roles.length > 0) {
      await tx
        .insert(staffRolesTable)
        .values(roles.map((role) => ({ userId: user.id, role })))
        .onConflictDoNothing();
    }
  });
}

/** Name and, for voters, organization: what ballots and voter lists show. */
export async function getUserDisplayFields(id: string) {
  const [user] = await db
    .select({
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      organization: votersTable.organization,
      organizationRole: votersTable.organizationRole,
    })
    .from(usersTable)
    .leftJoin(votersTable, eq(votersTable.userId, usersTable.id))
    .where(eq(usersTable.id, id))
    .limit(1);
  return user;
}

/**
 * Sync a user from Clerk's `user.updated` webhook. Upserts so the update still
 * lands when `user.created` was lost or arrives later. Undefined fields keep
 * their stored value. Someone who stops being a voter keeps their `voters` row
 * (marked inactive), since their organization still shows beside old ballots.
 */
export async function updateUser(user: ClerkUserFields & { isVoter: boolean }) {
  await db.transaction(async (tx) => {
    await tx
      .insert(usersTable)
      .values({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
      })
      .onConflictDoUpdate({
        target: usersTable.id,
        set: { firstName: user.firstName, lastName: user.lastName },
        setWhere: sql`(${usersTable.firstName}, ${usersTable.lastName}) is distinct from (excluded.first_name, excluded.last_name)`,
      });

    const profile = voterProfile(user);
    if (user.isVoter) {
      await tx
        .insert(votersTable)
        .values({ userId: user.id, ...profile, active: true })
        .onConflictDoUpdate({
          target: votersTable.userId,
          set: { ...profile, active: true, updatedAt: sql`now()` },
        });
    } else {
      await tx
        .update(votersTable)
        .set({ ...profile, active: false, updatedAt: sql`now()` })
        .where(eq(votersTable.userId, user.id));
    }

    if (user.roles !== undefined || user.isAdmin !== undefined) {
      await syncStaffRoles(tx, user.id, user.roles ?? [], user.isAdmin);
    }
  });
}

/**
 * Clerk `user.deleted`: keep the user (historical ballots and edits point at
 * it) but drop voter credentials and staff access.
 */
export async function deactivateUser(id: string) {
  await db.transaction(async (tx) => {
    await tx
      .update(votersTable)
      .set({ active: false, updatedAt: sql`now()` })
      .where(eq(votersTable.userId, id));
    await tx.delete(staffRolesTable).where(eq(staffRolesTable.userId, id));
  });
}

const hasStaffRole = (role: string) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(staffRolesTable)
      .where(
        and(
          eq(staffRolesTable.userId, usersTable.id),
          eq(staffRolesTable.role, role),
        ),
      ),
  );

const staffColumns = {
  id: usersTable.id,
  firstName: usersTable.firstName,
  lastName: usersTable.lastName,
  organization: votersTable.organization,
  isAdmin: sql<boolean>`${hasStaffRole("admin")}`,
  isVoter: sql<boolean>`coalesce(${votersTable.active}, false)`,
  /** Staff roles other than admin, which is `isAdmin`. */
  roles: sql<string[]>`coalesce((
    select array_agg(${staffRolesTable.role} order by ${staffRolesTable.role})
    from ${staffRolesTable}
    where ${staffRolesTable.userId} = ${usersTable.id}
      and ${staffRolesTable.role} <> 'admin'
  ), '{}')`,
};

/** Admins and everyone with a staff role, by last name. Voters can be staff too. */
export function listStaffUsers() {
  return db
    .select(staffColumns)
    .from(usersTable)
    .leftJoin(votersTable, eq(votersTable.userId, usersTable.id))
    .where(
      exists(
        db
          .select({ one: sql`1` })
          .from(staffRolesTable)
          .where(eq(staffRolesTable.userId, usersTable.id)),
      ),
    )
    .orderBy(asc(usersTable.lastName), asc(usersTable.firstName));
}

/** Accounts whose first or last name starts with the query, to add as staff. */
export function searchUsersByName(query: string, limit = 10) {
  const term = `${query.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  return db
    .select(staffColumns)
    .from(usersTable)
    .leftJoin(votersTable, eq(votersTable.userId, usersTable.id))
    .where(
      or(ilike(usersTable.firstName, term), ilike(usersTable.lastName, term)),
    )
    .orderBy(asc(usersTable.lastName), asc(usersTable.firstName))
    .limit(limit);
}

/**
 * Store a user's admin flag and staff roles right away, so the Staff page is
 * current before Clerk's webhook arrives (which then writes the same values).
 * Voter status is left alone.
 */
export async function setUserRoles(input: {
  id: string;
  roles: string[];
  isAdmin: boolean;
}) {
  await db.transaction((tx) =>
    syncStaffRoles(tx, input.id, input.roles, input.isAdmin),
  );
}

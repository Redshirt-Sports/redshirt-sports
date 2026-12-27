import "server-only";

import { staffRoles } from "@redshirt-sports/auth/roles";
import { listStaffUsers } from "@redshirt-sports/db/queries";

import type { StaffMember } from "@/features/staff/staff-actions";
import { requireArea } from "@/lib/access";

/** A staff user as the Staff page shows them. */
export function toMember(
  row: Awaited<ReturnType<typeof listStaffUsers>>[number],
) {
  return {
    id: row.id,
    name: `${row.firstName} ${row.lastName}`.trim(),
    organization: row.organization,
    isVoter: row.isVoter,
    isAdmin: row.isAdmin,
    roles: staffRoles({ roles: row.roles }),
  } satisfies StaffMember;
}

// Admin reads that must show the latest save, so none is cached: pages
// stream them inside Suspense.

export async function getStaff() {
  const { userId } = await requireArea("admin");
  const rows = await listStaffUsers();
  return { me: userId, staff: rows.map(toMember) };
}

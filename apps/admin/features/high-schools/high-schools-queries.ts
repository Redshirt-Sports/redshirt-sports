import "server-only";

import {
  listHighSchoolDuplicates,
  listHighSchoolStates,
  listHighSchoolsPage,
} from "@redshirt-sports/db/queries";

import { requireArea } from "@/lib/access";
import {
  HIGH_SCHOOLS_PAGE_SIZE,
  type HighSchoolFilters,
} from "./high-schools-filters";

// Every read is behind a desk and must show the latest save, so none is
// cached: the page streams them inside Suspense.

/** One page of the list, with each school's player count. */
export async function getHighSchoolsTable(filters: HighSchoolFilters) {
  await requireArea("portal", "recruiting");
  return listHighSchoolsPage({ ...filters, pageSize: HIGH_SCHOOLS_PAGE_SIZE });
}

export type HighSchoolsTable = Awaited<ReturnType<typeof getHighSchoolsTable>>;
export type HighSchoolRow = HighSchoolsTable["schools"][number];

/** The states on the list, for the filter. */
export async function getHighSchoolStates() {
  await requireArea("portal", "recruiting");
  return listHighSchoolStates();
}

/** Schools that look like one school entered more than once. */
export async function getHighSchoolDuplicates() {
  await requireArea("portal", "recruiting");
  return listHighSchoolDuplicates();
}

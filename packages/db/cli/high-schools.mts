/**
 * pnpm high-schools --private <pss2324_pu.csv> [--apply] [--out <file.json>] [--allow-remote]
 *
 * Add every US high school in the federal directory (NCES) to the high school list.
 *
 *   --private  The Private School Universe Survey CSV, unzipped from
 *              https://nces.ed.gov/surveys/pss/zip/pss2324_pu_csv.zip
 *   --apply    Add the new schools. Without it nothing is written.
 *   --out      Write the plan (new schools, and those held back) as JSON.
 *
 * Public schools are read from NCES as it runs. Schools already on the list are
 * never changed; one that might be a directory school holds it back until an
 * editor fixes its name or town, and the next run settles it. Writes go to
 * DATABASE_URL; anything but a local database needs --allow-remote.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { assertLocalDatabaseUrl } from "../src/utils/local-database";
import { hasFlag, loadCliEnv, readFlag } from "./cli-env";

loadCliEnv();
if (!hasFlag("--allow-remote")) {
  assertLocalDatabaseUrl(process.env.DATABASE_URL);
}
const privateFile = readFlag("--private");
if (!privateFile) throw new Error("Pass --private <pss2324_pu.csv>.");

const {
  fetchPublicHighSchools,
  parsePrivateHighSchools,
  planHighSchoolImport,
} = await import("../src/high-schools");
const { addDirectorySchools, listAllHighSchools } = await import(
  "../src/queries/high-schools"
);
const log = (line: string) => console.log(`• ${line}`);

const privateSchools = parsePrivateHighSchools(
  readFileSync(privateFile, "latin1"),
);
const [publicSchools, listed] = await Promise.all([
  fetchPublicHighSchools(),
  listAllHighSchools(),
]);
log(`${publicSchools.length} public and ${privateSchools.length} private.`);

const plan = planHighSchoolImport(
  [...publicSchools, ...privateSchools],
  listed,
);
log(
  `${listed.length} on the list: ${plan.matched} matched, ${plan.held.length} to review, ${plan.notFound.length} not in the directory.`,
);
for (const reason of ["other_town", "several", "similar_name"] as const) {
  const total = plan.held.filter((item) => item.reason === reason).length;
  log(`  ${reason}: ${total}`);
}
log(`${plan.add.length} schools to add.`);

const out = readFlag("--out");
if (out) {
  writeFileSync(out, `${JSON.stringify(plan, null, 2)}\n`);
  log(`Plan written to ${out}.`);
}
if (hasFlag("--apply")) {
  log(`Added ${await addDirectorySchools(plan.add)} schools.`);
} else {
  log("Dry run. Pass --apply to add them.");
}
process.exit(0);

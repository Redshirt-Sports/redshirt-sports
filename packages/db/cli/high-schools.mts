/**
 * pnpm high-schools (--list <file.csv> | --private <pss2324_pu.csv>) [--apply] [--out <file.json>] [--allow-remote]
 *
 * Add US high schools to the high school list, from one source at a time.
 *
 *   --list     A collected CSV with name, city and state columns, and any of
 *              mascot, colors, address, website and so on. Repeats, middle
 *              schools and club teams in it are left out.
 *   --private  The federal directory (NCES): public schools, and this file,
 *              the Private School Universe Survey CSV, unzipped from
 *              https://nces.ed.gov/surveys/pss/zip/pss2324_pu_csv.zip
 *   --apply    Add the new schools. Without it nothing is written.
 *   --out      Write the plan (new schools, those held back, rows left out) as JSON.
 *
 * Public schools are read from NCES as it runs. Schools already on the list keep
 * what they have, and gain only details they lack; one that might be an imported school holds it back until an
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
const listFile = readFlag("--list");
if (!privateFile === !listFile) {
  throw new Error("Pass --list <file.csv> or --private <pss2324_pu.csv>.");
}

const {
  fetchPublicHighSchools,
  parseCollectedHighSchools,
  parsePrivateHighSchools,
  planHighSchoolImport,
} = await import("../src/high-schools");
const {
  addDirectorySchools,
  fillHighSchoolDetails,
  listAllHighSchools,
  vacuumHighSchools,
} = await import("../src/queries/high-schools");
const log = (line: string) => console.log(`• ${line}`);

async function readDirectory(file: string) {
  const privateSchools = parsePrivateHighSchools(readFileSync(file, "latin1"));
  const publicSchools = await fetchPublicHighSchools();
  log(`${publicSchools.length} public and ${privateSchools.length} private.`);
  return { schools: [...publicSchools, ...privateSchools], skipped: [] };
}

function readList(file: string) {
  const read = parseCollectedHighSchools(readFileSync(file, "utf8"));
  log(`${read.schools.length} schools, ${read.skipped.length} rows left out.`);
  for (const reason of [
    "repeated",
    "not_a_high_school",
    "extra_team",
    "no_us_town",
  ] as const) {
    const total = read.skipped.filter((row) => row.reason === reason).length;
    log(`  ${reason}: ${total}`);
  }
  return read;
}

const { schools, skipped } = listFile
  ? readList(listFile)
  : await readDirectory(privateFile!);
const listed = await listAllHighSchools();

const plan = planHighSchoolImport(schools, listed);
log(
  `${listed.length} on the list: ${plan.matched} matched, ${plan.held.length} to review, ${plan.notFound.length} not in this source.`,
);
for (const reason of ["other_town", "several", "similar_name"] as const) {
  const total = plan.held.filter((item) => item.reason === reason).length;
  log(`  ${reason}: ${total}`);
}
log(
  `${plan.add.length} schools to add, ${plan.details.length} listed ones to fill in where blank.`,
);

const out = readFlag("--out");
if (out) {
  writeFileSync(out, `${JSON.stringify({ ...plan, skipped }, null, 2)}\n`);
  log(`Plan written to ${out}.`);
}
if (hasFlag("--apply")) {
  log(`Added ${await addDirectorySchools(plan.add)} schools.`);
  log(`Filled in ${await fillHighSchoolDetails(plan.details)} schools.`);
  await vacuumHighSchools();
} else {
  log("Dry run. Pass --apply to add them.");
}
process.exit(0);

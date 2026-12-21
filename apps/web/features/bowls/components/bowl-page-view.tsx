import { bowlPaths } from "@redshirt-sports/db/bowl-projections";
import Link from "next/link";

import {
  type BowlPageModel,
  bowlEditionLabel,
  bowlEditionPath,
  bowlTitle,
} from "@/features/bowls/bowls-queries";
import { BowlShareActions } from "@/features/bowls/components/bowl-share-actions";
import { BowlSlate } from "@/features/bowls/components/bowl-slate";
import { BracketEditionPicker } from "@/features/brackets/components/bracket-edition-picker";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

function Stat({
  label,
  value,
  of,
}: {
  label: string;
  value: string | number;
  /** A total shown small after the value: "15 /17". */
  of?: number;
}) {
  return (
    <div className="flex flex-col gap-1 bg-background px-4 py-3">
      <dt className="text-[0.6875rem] text-muted-foreground uppercase tracking-[0.08em]">
        {label}
      </dt>
      <dd className="font-bold font-display text-3xl tabular leading-none tracking-tight">
        {value}
        {of !== undefined ? (
          <span className="font-medium text-base text-muted-foreground">
            /{of}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

/**
 * The masthead (title, byline, note, the numbers that matter, picker and
 * share), then every bowl by date.
 */
export function BowlPageView({
  model,
  logo,
}: {
  model: BowlPageModel;
  /** The site wordmark for the share image. */
  logo?: React.ComponentProps<typeof BowlShareActions>["logo"];
}) {
  const { edition, matchups, editions, seasons, changes } = model;
  const paths = bowlPaths(edition.sportSlug, edition.year);
  const published = edition.publishedAt
    ? dateFormat.format(edition.publishedAt)
    : null;
  // An edit shows as an update only on a later day than publishing.
  const updated =
    published && edition.updatedAt
      ? dateFormat.format(edition.updatedAt)
      : null;
  const byline =
    edition.kind === "official" ? "Redshirt Sports" : edition.author?.name;
  const filled = matchups.filter(({ a, b }) => a && b).length;
  const optOuts = matchups
    .flatMap(({ a, b }) => [a, b])
    .filter((pick) => pick?.replaces).length;
  const firstKickoff = matchups.find(({ game }) => game.kickoffAt)?.game
    .kickoffAt;

  return (
    <div className="flex flex-col gap-10 pb-16">
      <header className="border-b">
        <div className="mx-auto grid w-full min-w-0 max-w-site gap-6 px-4 pt-8 pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:px-6 lg:pt-12">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="kicker text-primary">
              {edition.kind === "official"
                ? "Bowl schedule"
                : "Bowl projections"}
            </p>
            <h1 className="max-w-3xl text-balance font-bold font-display text-4xl tracking-tight sm:text-5xl">
              {bowlTitle(edition)}
            </h1>
            <p className="text-muted-foreground text-sm">
              {edition.kind === "projection" && edition.author ? (
                <>
                  By{" "}
                  <Link
                    href={`/people/${edition.author.slug}`}
                    className="font-medium text-foreground underline-offset-4 hover:underline"
                  >
                    {edition.author.name}
                  </Link>
                </>
              ) : (
                "By Redshirt Sports"
              )}
              {published ? ` · Published ${published}` : ""}
              {updated && updated !== published ? ` · Updated ${updated}` : ""}
            </p>
            {edition.publicNote ? (
              <p className="max-w-prose border-primary border-l-2 pl-3 text-pretty text-sm">
                {edition.publicNote}
              </p>
            ) : null}
            {edition.articleUrl ? (
              <p className="text-sm">
                <a
                  href={edition.articleUrl}
                  className="font-medium underline underline-offset-4"
                >
                  Read the full breakdown
                </a>
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 lg:items-end">
            <BracketEditionPicker
              seasons={seasons.map((season) => ({
                year: season,
                href: bowlPaths(edition.sportSlug, season).season,
              }))}
              year={edition.year}
              editions={editions.map((item) => ({
                href: bowlEditionPath(item),
                label: bowlEditionLabel(item),
              }))}
              currentHref={bowlEditionPath(edition)}
              editionLabel={
                edition.kind === "official" ? "Lineup" : "Projection"
              }
              editionWidth="w-72"
            />
            <BowlShareActions
              matchups={matchups}
              title={bowlTitle(edition)}
              subtitle={[
                byline ? `By ${byline}` : null,
                `${filled} of ${matchups.length} matchups set`,
              ]
                .filter(Boolean)
                .join(" · ")}
              filename={`redshirt-sports-bowls-${edition.year}${
                edition.kind === "projection"
                  ? `-week-${edition.weekNumber}${edition.author ? `-${edition.author.slug}` : ""}`
                  : ""
              }`}
              logo={logo}
            />
          </div>

          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-4 lg:col-span-2">
            <Stat label="Bowls" value={matchups.length} />
            <Stat label="Matchups set" value={filled} of={matchups.length} />
            <Stat label="Opt-outs" value={optOuts} />
            {changes ? (
              <Stat
                label={`New since Week ${changes.since.weekNumber}`}
                value={changes.keys.length}
              />
            ) : (
              <Stat
                label="First kickoff"
                value={firstKickoff ? dateFormat.format(firstKickoff) : "TBA"}
              />
            )}
          </dl>
        </div>
      </header>

      <section
        aria-label="Bowl games"
        className="mx-auto w-full min-w-0 max-w-site px-4 lg:px-6"
      >
        <BowlSlate matchups={matchups} newKeys={new Set(changes?.keys)} />
      </section>

      {edition.kind === "projection" ? (
        <p className="mx-auto w-full max-w-site px-4 text-muted-foreground text-xs lg:px-6">
          A projection, not the announced matchups.
          {changes ? (
            <>
              {" "}
              <span className="font-bold text-primary uppercase">New</span>{" "}
              marks a team that wasn&rsquo;t in that bowl in{" "}
              <Link
                href={bowlEditionPath(changes.since)}
                className="underline underline-offset-2"
              >
                the Week {changes.since.weekNumber} projection
              </Link>
              .
            </>
          ) : null}{" "}
          Playoff games are in the{" "}
          <Link
            href={`/college/${edition.sportSlug}/playoffs/fbs`}
            className="underline underline-offset-2"
          >
            FBS bracket
          </Link>
          . All bowls on{" "}
          <Link href={paths.landing} className="underline underline-offset-2">
            the latest season page
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

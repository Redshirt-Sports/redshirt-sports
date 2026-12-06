import { bowlPaths } from "@redshirt-sports/db/bowl-projections";
import Link from "next/link";

import { BowlGrid } from "@/components/bowls/bowl-grid";
import { BowlShareActions } from "@/components/bowls/bowl-share-actions";
import { BracketEditionPicker } from "@/components/bracket/bracket-edition-picker";
import {
  type BowlPageModel,
  bowlEditionLabel,
  bowlEditionPath,
  bowlTitle,
} from "@/lib/bowl-data";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

/** Edits more than an hour after publishing show as an update. */
const UPDATE_GRACE_MS = 60 * 60 * 1000;

/**
 * Title, byline, note, article link, season/projection picker, share, and
 * every bowl.
 */
export function BowlPageView({
  model,
  logo,
}: {
  model: BowlPageModel;
  /** The site wordmark for the share image. */
  logo?: React.ComponentProps<typeof BowlShareActions>["logo"];
}) {
  const { edition, matchups, editions, seasons } = model;
  const paths = bowlPaths(edition.sportSlug, edition.year);
  const updated =
    edition.publishedAt &&
    edition.updatedAt &&
    edition.updatedAt.getTime() - edition.publishedAt.getTime() >
      UPDATE_GRACE_MS
      ? edition.updatedAt
      : null;
  const byline =
    edition.kind === "official" ? "Redshirt Sports" : edition.author?.name;
  const filled = matchups.filter(({ a, b }) => a && b).length;

  return (
    <div className="flex flex-col gap-6 pb-12">
      <header className="mx-auto flex w-full min-w-0 max-w-site flex-col gap-3 px-4 pt-6 lg:px-6">
        <p className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase">
          {edition.kind === "official" ? "Bowl schedule" : "Bowl projections"}
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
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
          {edition.publishedAt
            ? ` · Published ${dateFormat.format(edition.publishedAt)}`
            : ""}
          {updated ? ` · Updated ${dateFormat.format(updated)}` : ""}
        </p>
        {edition.publicNote ? (
          <p className="max-w-prose text-sm">{edition.publicNote}</p>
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
          editionLabel="Projection"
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
      </header>

      <section
        aria-label="Bowl games"
        className="mx-auto w-full min-w-0 max-w-site px-4 lg:px-6"
      >
        <BowlGrid matchups={matchups} />
      </section>

      {edition.kind === "projection" ? (
        <p className="mx-auto w-full max-w-site px-4 text-muted-foreground text-xs lg:px-6">
          A projection, not the announced matchups. Playoff games are in the{" "}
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

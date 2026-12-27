import { JsonLdScript } from "@/components/json-ld";
import { bowlPageJsonLd } from "@/features/bowls/bowl-json-ld";
import {
  bowlSeasonPath,
  loadBowlProjectionPage,
  loadBowlSeasonPage,
  loadLatestBowlPage,
} from "@/features/bowls/bowls-queries";
import { BowlPageView } from "@/features/bowls/components/bowl-page-view";
import { fetchGlobalSeoSettings } from "@/lib/global-seo-settings";

/** The newest season: its official lineup once published, else its newest projection. */
export async function LatestBowls({ sport }: { sport: string }) {
  const [model, settings] = await Promise.all([
    loadLatestBowlPage({ sport }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${sport}`}
        data={bowlPageJsonLd(model.edition, `/college/${sport}/bowls`)}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export async function SeasonBowls({
  sport,
  year,
}: {
  sport: string;
  year: string;
}) {
  const [model, settings] = await Promise.all([
    loadBowlSeasonPage({ sport, year }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${sport}-${year}`}
        data={bowlPageJsonLd(model.edition, bowlSeasonPath(model))}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

/** One writer's projection for a week. */
export async function ProjectionBowls({
  sport,
  year,
  author,
  week,
}: {
  sport: string;
  year: string;
  author: string;
  week: string;
}) {
  const input = { sport, year, author, week };
  const [model, settings] = await Promise.all([
    loadBowlProjectionPage(input),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${input.sport}-${input.year}-${input.author}-${input.week}`}
        data={bowlPageJsonLd(
          model.edition,
          `/college/${input.sport}/bowls/${input.year}/projections/${input.author}/${input.week}`,
        )}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

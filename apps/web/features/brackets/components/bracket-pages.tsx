import { JsonLdScript } from "@/components/json-ld";
import { bracketPageJsonLd } from "@/features/brackets/bracket-json-ld";
import {
  bracketPaths,
  bracketSeasonPath,
  loadBracketBuilder,
  loadBracketPage,
  loadLatestBracketPage,
} from "@/features/brackets/brackets-queries";
import { BracketPageView } from "@/features/brackets/components/bracket-page-view";
import { BracketBuilder } from "@/features/brackets/components/builder/bracket-builder";
import { fetchGlobalSeoSettings } from "@/lib/global-seo-settings";

export async function LatestBracket({
  sport,
  division,
}: {
  sport: string;
  division: string;
}) {
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadLatestBracketPage({ sport, division }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bracket-${sport}-${division}`}
        data={bracketPageJsonLd(
          model.edition,
          bracketPaths(sport, division).landing,
        )}
      />
      <BracketPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export async function SeasonBracket({
  sport,
  division,
  year,
}: {
  sport: string;
  division: string;
  year: string;
}) {
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadBracketPage({ sport, division, year }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bracket-${sport}-${division}-${year}`}
        data={bracketPageJsonLd(model.edition, bracketSeasonPath(model))}
      />
      <BracketPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export async function ProjectionBracket({
  sport,
  division,
  year,
  week,
}: {
  sport: string;
  division: string;
  year: string;
  week: string;
}) {
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadBracketPage({ sport, division, year, week }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bracket-${sport}-${division}-${year}-${week}`}
        data={bracketPageJsonLd(
          model.edition,
          `/college/${sport}/playoffs/${division}/${year}/projections/${week}`,
        )}
      />
      <BracketPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export async function BracketBuilderSection({
  sport,
  division,
}: {
  sport: string;
  division: string;
}) {
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadBracketBuilder({ sport, division }),
    fetchGlobalSeoSettings(),
  ]);
  return <BracketBuilder model={model} logo={settings?.footerLogo} />;
}

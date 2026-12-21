import type { BowlMatchup } from "@redshirt-sports/db/bowl-projections";

import CustomImage from "@/components/sanity-image";
import { BowlGrid } from "@/features/bowls/components/bowl-grid";

type LogoImage = Parameters<typeof CustomImage>[0]["image"];

/**
 * The projection as a shareable image: light theme, three columns, under the
 * Redshirt Sports logo with the byline. It sits off screen until captured.
 */
export function BowlExportFrame({
  matchups,
  title,
  subtitle,
  logo,
  ref,
}: {
  matchups: BowlMatchup[];
  title: string;
  /** "By Jane Doe · Week 14 projection". */
  subtitle: string;
  /** The site wordmark for light backgrounds, from the site settings. */
  logo: LogoImage | undefined;
  ref: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      aria-hidden
      inert
      className="pointer-events-none fixed top-0 -left-[100000px]"
    >
      <div
        ref={ref}
        className="light flex w-[1080px] flex-col gap-6 bg-background p-10 text-foreground"
      >
        <div className="flex items-center justify-between gap-8 border-b-2 border-primary pb-5">
          <div className="flex flex-col gap-1">
            <p className="font-display text-3xl font-bold tracking-tight">
              {title}
            </p>
            <p className="text-muted-foreground text-base">{subtitle}</p>
          </div>
          {logo ? (
            <CustomImage
              image={logo}
              alt="Redshirt Sports"
              height={44}
              className="h-11 w-auto"
              loading="eager"
              crossOrigin="anonymous"
              quality={100}
            />
          ) : (
            <span className="font-display text-2xl font-bold tracking-tight">
              Redshirt Sports
            </span>
          )}
        </div>
        <BowlGrid
          matchups={matchups}
          linked={false}
          eager
          className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3"
        />
        <p className="text-center text-muted-foreground text-sm">
          Every bowl projection at redshirtsports.com
        </p>
      </div>
    </div>
  );
}

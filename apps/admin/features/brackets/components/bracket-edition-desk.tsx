import { Bracket } from "@redshirt-sports/ui/components/bracket";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getBracketEditionPage } from "@/features/brackets/brackets-queries";
import { BracketEditor } from "@/features/brackets/components/bracket-editor";
import { bracketEditionName, bracketFormatLabel } from "@/lib/bracket-season";

/** One bracket: its heading and embed id, the editor, and a preview. */
export async function BracketEditionDesk({ editionId }: { editionId: string }) {
  const page = await getBracketEditionPage(editionId);
  if (!page) notFound();
  const { edition, spec, view, slots, games, schools, publicUrl } = page;
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/brackets"
          className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase hover:underline"
        >
          Playoff brackets
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">
          {edition.year} {bracketFormatLabel(edition)}:{" "}
          {bracketEditionName(edition)}
        </h1>
        <p className="text-muted-foreground font-mono text-xs">
          Embed ID {edition.id}
        </p>
      </div>

      <BracketEditor
        edition={{
          id: edition.id,
          status: edition.status,
          articleUrl: edition.articleUrl,
          publicNote: edition.publicNote,
        }}
        publicUrl={publicUrl}
        slots={slots}
        games={games}
        schools={schools}
        leagues={(spec.leagues ?? []).map((league) => league.label)}
      />

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Preview</h2>
        <Bracket
          view={view}
          renderTeam={(team) => (
            <span className="truncate">{team.shortName ?? team.name}</span>
          )}
        />
      </section>
    </div>
  );
}

export function BracketEditionDeskSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6" aria-busy="true">
      <span className="sr-only">Loading the bracket</span>
      <Skeleton className="h-20 w-full max-w-2xl" />
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}

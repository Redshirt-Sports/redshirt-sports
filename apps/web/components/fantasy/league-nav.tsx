import { cn } from "@redshirt-sports/ui/lib/utils";
import Link from "next/link";

export type LeagueSection =
  | "overview"
  | "draft"
  | "matchup"
  | "lineup"
  | "players"
  | "activity";

const SECTIONS: { key: LeagueSection; label: string; path: string }[] = [
  { key: "overview", label: "League", path: "" },
  { key: "draft", label: "Draft", path: "/draft" },
  { key: "matchup", label: "Matchup", path: "/matchup" },
  { key: "lineup", label: "Lineup", path: "/lineup" },
  { key: "players", label: "Players", path: "/players" },
  { key: "activity", label: "Activity", path: "/activity" },
];

/** Tabs across a league's pages, once sign-ups are closed. */
export function LeagueNav({
  leagueId,
  current,
}: {
  leagueId: string;
  current: LeagueSection;
}) {
  return (
    <nav aria-label="League" className="-mx-1 overflow-x-auto">
      <ul className="flex gap-1 border-b">
        {SECTIONS.map((section) => (
          <li key={section.key}>
            <Link
              href={`/fantasy/leagues/${leagueId}${section.path}`}
              aria-current={section.key === current ? "page" : undefined}
              className={cn(
                "inline-block border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                section.key === current
                  ? "border-primary text-foreground"
                  : "text-muted-foreground hover:text-foreground border-transparent",
              )}
            >
              {section.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

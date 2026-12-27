import type { RankingsTabId } from "@/features/rankings/components/rankings-tabs";

export function rankingsTabActiveFromPath(pathname: string): RankingsTabId {
  if (pathname.includes("/methodology")) {
    return "methodology";
  }
  if (pathname.includes("/history")) {
    return "history";
  }
  if (pathname.endsWith("/voters") || pathname.includes("/voters/")) {
    return "voters";
  }
  if (pathname.includes("/ballots")) {
    return "ballots";
  }
  return "poll";
}

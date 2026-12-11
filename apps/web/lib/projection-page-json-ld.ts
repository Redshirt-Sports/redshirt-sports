import type { PageCrumb } from "@/lib/page-json-ld";
import { sportHubPath, sportNavLabel } from "@/lib/sport-nav";

/** Home › sport: the start of every projection page's trail. */
export function sportCrumbs(sport: string): PageCrumb[] {
  return [
    { name: "Home", path: "/" },
    { name: sportNavLabel(sport, sport), path: sportHubPath(sport) },
  ];
}

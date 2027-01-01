import Link from "next/link";

import type { EntryKind } from "@/features/portal/components/entry-fields";
import { DESKS } from "@/features/portal/desks";

const VIEWS = {
  list: { label: "All schools", path: "/high-schools" },
  duplicates: { label: "Find duplicates", path: "/high-schools/duplicates" },
  import: { label: "Import CSV", path: "/high-schools/import" },
} as const;

/**
 * The High schools heading and its views, under either desk. Static, so
 * it paints before any data.
 */
export function HighSchoolsHeader({
  kind,
  view,
}: {
  kind: EntryKind;
  view: keyof typeof VIEWS;
}) {
  const desk = DESKS[kind];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Link
          href={desk.base}
          className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase hover:underline"
        >
          {desk.eyebrow}
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">High schools</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">
          The list the high school field picks from, shared by both desks. A new
          name or a merge changes it on every linked player; push to publish.
        </p>
      </div>
      <nav aria-label="High school views">
        <ul className="flex gap-1 border-b">
          {Object.entries(VIEWS).map(([key, item]) => {
            const current = key === view;
            return (
              <li key={key}>
                <Link
                  href={`${desk.base}${item.path}`}
                  aria-current={current ? "page" : undefined}
                  className={`-mb-px inline-flex border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                    current
                      ? "border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground border-transparent"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

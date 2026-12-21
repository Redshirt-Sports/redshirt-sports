import {
  NavFeatureCard,
  NavListItem,
  NavSectionLabel,
  navMegaPanelClass,
} from "@/components/chrome/nav-list-item";
import type { NavColumnItem } from "@/components/navbar";

type ColumnLink = NavColumnItem["links"][number] & { href: string };

/** Links in a column that resolved to a URL. */
export function columnLinks(item: NavColumnItem): ColumnLink[] {
  return item.links.filter((link): link is ColumnLink => Boolean(link.href));
}

/** The column's feature card, when it has a title and a URL to link to. */
export function columnFeature(item: NavColumnItem) {
  const feature = item.feature;
  const title = feature?.title?.trim();
  if (!feature?.href || !title) return null;
  return { ...feature, title, href: feature.href };
}

/**
 * Links grouped by their section, in the order each section first appears.
 * Links with no section form an unlabeled group.
 */
export function columnSections(links: ColumnLink[]) {
  const sections = new Map<string, ColumnLink[]>();
  for (const link of links) {
    const label = link.section?.trim() ?? "";
    sections.set(label, [...(sections.get(label) ?? []), link]);
  }
  return [...sections].map(([label, sectionLinks]) => ({
    label,
    links: sectionLinks,
  }));
}

function ColumnLinkItem({ link }: { link: ColumnLink }) {
  return (
    <NavListItem
      href={link.href}
      title={link.name}
      openInNewTab={link.openInNewTab}
    >
      {link.description}
    </NavListItem>
  );
}

/**
 * Dropdown for an editor-built column of links. With a feature card it uses
 * the sport menu's layout: the card on the left, sectioned links on the right.
 */
export function ColumnMenuContent({ item }: { item: NavColumnItem }) {
  const links = columnLinks(item);
  const feature = columnFeature(item);

  if (feature) {
    return (
      <div className={navMegaPanelClass}>
        <NavFeatureCard
          href={feature.href}
          kicker={feature.kicker}
          title={feature.title}
          description={feature.description}
          cta={feature.linkText}
          openInNewTab={feature.openInNewTab}
        />
        <div className="grid content-start gap-3">
          {columnSections(links).map((section) => (
            <div key={section.label || "links"}>
              {section.label ? (
                <NavSectionLabel>{section.label}</NavSectionLabel>
              ) : null}
              <ul className="grid gap-0.5">
                {section.links.map((link) => (
                  <ColumnLinkItem key={link._key} link={link} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <ul
      className={
        links.length > 3
          ? "grid w-[440px] grid-cols-2 gap-1 p-1"
          : "grid w-[260px] gap-1 p-1"
      }
    >
      {links.map((link) => (
        <ColumnLinkItem key={link._key} link={link} />
      ))}
    </ul>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A page's eyebrow, title and blurb. Static, so it paints before the page's
 * data.
 */
export function PageHeader({
  eyebrow,
  eyebrowHref,
  title,
  actions,
  children,
}: {
  eyebrow?: ReactNode;
  /** Makes the eyebrow a link back up: the desk or list this page sits under. */
  eyebrowHref?: string;
  title: ReactNode;
  /** Buttons at the end of the header row. */
  actions?: ReactNode;
  /** The blurb under the title. */
  children?: ReactNode;
}) {
  const eyebrowClass =
    "text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase";
  const heading = (
    <div className="flex flex-col gap-1">
      {eyebrow && eyebrowHref ? (
        <Link href={eyebrowHref} className={`${eyebrowClass} hover:underline`}>
          {eyebrow}
        </Link>
      ) : eyebrow ? (
        <p className={eyebrowClass}>{eyebrow}</p>
      ) : null}
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {children ? (
        <p className="text-muted-foreground max-w-2xl text-sm">{children}</p>
      ) : null}
    </div>
  );
  if (!actions) return heading;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      {heading}
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

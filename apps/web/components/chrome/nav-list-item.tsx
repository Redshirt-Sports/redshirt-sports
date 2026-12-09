import { NavigationMenuLink } from "@redshirt-sports/ui/components/navigation-menu";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** shadcn NavigationMenu list row: a title with an optional one-line description. */
export function NavListItem({
  href,
  title,
  children,
  openInNewTab = false,
  className,
}: {
  href: string;
  title: ReactNode;
  children?: ReactNode;
  openInNewTab?: boolean | null;
  className?: string;
}) {
  return (
    <li>
      <NavigationMenuLink
        render={
          <Link
            href={href}
            prefetch={false}
            className={cn("block", className)}
            {...(openInNewTab
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          />
        }
      >
        <div className="text-sm font-medium leading-none">{title}</div>
        {children ? (
          <p className="line-clamp-2 text-sm leading-snug text-muted-foreground">
            {children}
          </p>
        ) : null}
      </NavigationMenuLink>
    </li>
  );
}

/** Small uppercase section heading inside a dropdown. */
export function NavSectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="kicker px-2 pt-1 pb-1.5 text-muted-foreground">
      {children}
    </div>
  );
}

/** The big card on the left of a mega dropdown (a sport's news hub, a column's feature). */
export function NavFeatureCard({
  href,
  kicker,
  title,
  description,
  cta,
  openInNewTab = false,
}: {
  href: string;
  kicker?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  cta?: ReactNode;
  openInNewTab?: boolean | null;
}) {
  return (
    <NavigationMenuLink
      render={
        <Link
          href={href}
          prefetch={false}
          className="flex h-full min-h-44 flex-col justify-end rounded-md bg-linear-to-br from-primary/15 via-muted/60 to-muted p-5 no-underline outline-hidden select-none focus:shadow-md"
          {...(openInNewTab
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        />
      }
    >
      {kicker ? <span className="kicker text-primary">{kicker}</span> : null}
      <span className="mt-1 font-display text-2xl font-bold leading-tight">
        {title}
      </span>
      {description ? (
        <span className="mt-2 text-sm leading-snug text-muted-foreground">
          {description}
        </span>
      ) : null}
      {cta ? (
        <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium">
          {cta}
          <ArrowRight className="size-3.5" aria-hidden />
        </span>
      ) : null}
    </NavigationMenuLink>
  );
}

/** Width and columns of a mega dropdown: feature card left, lists right. */
export const navMegaPanelClass =
  "grid w-[560px] gap-3 p-1 lg:w-[620px] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]";

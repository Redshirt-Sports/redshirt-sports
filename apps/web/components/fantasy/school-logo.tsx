import type { SanityImageData } from "@redshirt-sports/sanity/image";
import { cn } from "@redshirt-sports/ui/lib/utils";

import CustomImage from "@/components/sanity-image";

const SIZES = {
  sm: { box: "size-6", pixels: 48 },
  md: { box: "size-8", pixels: 64 },
} as const;

/**
 * A player's school logo, from the Sanity asset ids the fantasy queries
 * return. The box is the same size with or without a logo, so rows never
 * shift.
 */
export function SchoolLogo({
  logo,
  logoDark = null,
  school,
  size = "sm",
  className,
}: {
  logo: string | null;
  logoDark?: string | null;
  school: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const { box, pixels } = SIZES[size];
  return (
    <span
      className={cn(
        box,
        "inline-flex shrink-0 items-center justify-center",
        className,
      )}
    >
      {logo && school ? (
        <CustomImage
          // `dark` is the school's dark-mode logo, as the rankings queries nest it.
          image={
            {
              id: logo,
              ...(logoDark ? { dark: { id: logoDark } } : {}),
            } as SanityImageData
          }
          width={pixels}
          height={pixels}
          sizes={`${pixels / 2}px`}
          mode="contain"
          logo
          className="size-full object-contain"
          alt={`${school} logo`}
        />
      ) : (
        <span aria-hidden className="bg-muted size-full rounded-full" />
      )}
    </span>
  );
}

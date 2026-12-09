import CustomImage from "@/components/sanity-image";

type TeamMarkProps = {
  image: unknown;
  shortName?: string | null;
  abbreviation?: string | null;
  name?: string | null;
  size?: "xs" | "sm" | "md" | "table";
  schoolLabel?: string;
  /**
   * Loads the logo at once and with CORS, for markup that gets printed or
   * drawn to an image, where a lazy or tainted logo would be missing.
   */
  eager?: boolean;
  /**
   * Drawn on a white tile in both themes: always the light logo, and no
   * dark-mode edge. The edge is a CSS filter, and Safari stops painting a
   * lazy logo whose filter sits inside another (a faded tile's grayscale)
   * until something repaints it, like a hover.
   */
  onWhite?: boolean;
};

/** The image without its dark-mode version, for a white background. */
function lightOnly(image: unknown) {
  if (!image || typeof image !== "object" || !("dark" in image)) return image;
  const { dark: _dark, ...light } = image as { dark: unknown };
  return light;
}

function initialsForTeam(
  abbreviation?: string | null,
  shortName?: string | null,
  name?: string | null,
): string {
  const source = abbreviation ?? shortName ?? name ?? "?";
  return source.slice(0, 4).toUpperCase();
}

export function TeamMark({
  image,
  shortName,
  abbreviation,
  name,
  size = "sm",
  schoolLabel,
  eager = false,
  onWhite = false,
}: TeamMarkProps) {
  const dim =
    size === "xs" ? 20 : size === "sm" ? 28 : size === "table" ? 32 : 40;
  const label = schoolLabel ?? `${shortName ?? name ?? "Team"} logo`;

  if (image) {
    return (
      <CustomImage
        image={
          (onWhite ? lightOnly(image) : image) as Parameters<
            typeof CustomImage
          >[0]["image"]
        }
        width={dim}
        height={dim}
        className={
          size === "xs"
            ? "size-5 shrink-0 object-contain"
            : size === "sm"
              ? "size-7 shrink-0 object-contain"
              : size === "table"
                ? "size-8 shrink-0 object-contain"
                : "size-10 shrink-0 object-contain"
        }
        mode="contain"
        logo={!onWhite}
        alt={label}
        {...(eager
          ? { loading: "eager" as const, crossOrigin: "anonymous" as const }
          : {})}
      />
    );
  }

  return (
    <span
      className={
        size === "xs"
          ? "inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 bg-muted font-display text-[0.5em] font-bold tracking-wide text-muted-foreground"
          : size === "table"
            ? "inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 bg-muted font-display text-[0.62em] font-bold tracking-wide text-muted-foreground"
            : "inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 bg-muted font-display text-[0.62em] font-bold tracking-wide text-muted-foreground"
      }
      title={shortName ?? name ?? undefined}
      aria-hidden
    >
      {initialsForTeam(abbreviation, shortName, name)}
    </span>
  );
}

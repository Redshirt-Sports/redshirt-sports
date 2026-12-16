"use client";
import {
  processImageData,
  SANITY_BASE_URL,
  type SanityImageInput,
  type SanityImageProps,
} from "@redshirt-sports/sanity/image";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { type ComponentProps, useCallback, useState } from "react";
import {
  SanityImage as BaseSanityImage,
  type WrapperProps,
} from "sanity-image";

type CustomSanityImageProps = SanityImageProps & {
  quality?: number;
  priority?: boolean;
  /**
   * A school logo. Without a version for dark mode it gets a thin light edge
   * there, so a black or navy mark doesn't vanish into the background.
   */
  logo?: boolean;
  /**
   * For an SVG drawn large: serve it as WebP from Sanity, in a srcset of
   * these widths. Browsers can scale an SVG up blurry when it sits under a
   * CSS filter, and sanity-image always serves SVGs as they are.
   */
  raster?: readonly number[];
};

/**
 * A Sanity SVG asset's URL as WebP at `width`, or null for any other asset.
 * Ids look like `image-<hash>-200x200-svg`.
 */
export function svgRasterUrl(id: string, width: number): string | null {
  const match = /^image-([a-f0-9]+-\d+x\d+)-svg$/.exec(id);
  return match ? `${SANITY_BASE_URL}${match[1]}.svg?fm=webp&w=${width}` : null;
}

/** The light edge a school logo without a dark-mode version gets. */
export const DARK_LOGO_EDGE = "dark:drop-shadow-[0_0_1px_rgb(255_255_255/0.9)]";

type LqipImgProps = ComponentProps<"img"> & {
  /** Blurred LQIP data URL, shown behind the image until it loads. */
  "data-lqip-src"?: string;
};

/**
 * Element for sanity-image's `as` prop. The blurred preview (LQIP) is the
 * image's own CSS background, so the real image paints as soon as the browser
 * decodes it, before React hydrates.
 *
 * Don't pass sanity-image's `preview` prop instead: it renders the real image
 * at 10x10px and `opacity: 0` until a React `onLoad` handler reveals it, so
 * every hero image waited for the whole JS bundle to download and hydrate.
 * That held back desktop LCP by seconds on slow connections.
 *
 * The background is cleared once the image loads, so a transparent logo
 * doesn't keep a blurred blob behind it. Before hydration it stays, which
 * only shows through transparent pixels.
 */
function LqipImg({
  "data-lqip-src": lqip,
  style,
  onLoad,
  ...props
}: LqipImgProps) {
  const [loaded, setLoaded] = useState(false);
  // Covers images that finished loading before hydration, when onLoad has
  // already fired and React will never see it.
  const ref = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) setLoaded(true);
  }, []);

  const placeholder =
    lqip && !loaded
      ? {
          backgroundImage: `url("${lqip}")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : undefined;

  return (
    // biome-ignore lint/a11y/useAltText: sanity-image always passes alt through props
    <img
      {...props}
      ref={ref}
      style={placeholder ? { ...placeholder, ...style } : style}
      onLoad={(event) => {
        setLoaded(true);
        onLoad?.(event);
      }}
    />
  );
}

function ImageWrapper({
  preview,
  ...props
}: WrapperProps<"img"> & { preview?: string }) {
  return (
    <BaseSanityImage
      as={LqipImg}
      baseUrl={SANITY_BASE_URL}
      {...props}
      {...(preview ? { "data-lqip-src": preview } : {})}
    />
  );
}

/**
 * Render dimensions: explicit props first; a missing side is derived from the
 * asset's aspect ratio; with neither prop, fall back to the asset's size.
 */
export function renderSize(
  width: number | undefined,
  height: number | undefined,
  assetWidth: number | undefined,
  assetHeight: number | undefined,
): { width?: number; height?: number } {
  const ratio =
    assetWidth && assetHeight ? assetHeight / assetWidth : undefined;
  if (width && height) return { width, height };
  if (width) {
    return ratio ? { width, height: Math.round(width * ratio) } : { width };
  }
  if (height) {
    return ratio ? { width: Math.round(height / ratio), height } : { height };
  }
  return {
    ...(assetWidth ? { width: assetWidth } : {}),
    ...(assetHeight ? { height: assetHeight } : {}),
  };
}

function warnMissingAlt(id: string, alt: string) {
  if (process.env.NODE_ENV === "development" && !alt) {
    console.warn(`[SanityImage] Missing alt text for image: ${id}`);
  }
}

/**
 * A school logo's version for dark mode, nested as `image.dark` by the
 * queries (and the Postgres copy) when the school has one.
 */
function darkVersion(image: SanityImageInput) {
  if (!image || typeof image !== "object" || !("dark" in image)) return null;
  const { dark, ...light } = image as typeof image & { dark: unknown };
  return dark && typeof dark === "object"
    ? { light: light as SanityImageInput, dark: dark as SanityImageInput }
    : null;
}

function SanityImage({ logo = false, ...props }: CustomSanityImageProps) {
  const versions = darkVersion(props.image);
  if (!versions) {
    return (
      <SingleSanityImage
        {...props}
        className={logo ? cn(props.className, DARK_LOGO_EDGE) : props.className}
      />
    );
  }
  // Both render; CSS shows the one for the current theme.
  return (
    <>
      <SingleSanityImage
        {...props}
        image={versions.light}
        className={cn(props.className, "dark:hidden")}
      />
      <SingleSanityImage
        {...props}
        image={versions.dark}
        className={cn(props.className, "hidden dark:inline-block")}
      />
    </>
  );
}

function SingleSanityImage({
  image,
  quality = 75,
  priority = false,
  queryParams,
  alt,
  width,
  height,
  className,
  loading,
  sizes,
  raster,
  ...props
}: CustomSanityImageProps) {
  if (typeof image === "string") {
    if (!image) {
      return null;
    }

    return (
      <img
        src={image}
        alt={alt ?? ""}
        width={width}
        height={height}
        className={className}
        loading={priority ? "eager" : (loading ?? "lazy")}
        fetchPriority={priority ? "high" : undefined}
        sizes={sizes}
      />
    );
  }

  const processedImageData = processImageData(image);

  if (!processedImageData) {
    return null;
  }

  const resolvedAlt = alt ?? processedImageData.alt;
  warnMissingAlt(processedImageData.id, resolvedAlt);

  const {
    width: assetWidth,
    height: assetHeight,
    ...imageData
  } = processedImageData;

  const widest = raster?.at(-1);
  const rasterSrc = widest ? svgRasterUrl(imageData.id, widest) : null;
  if (raster && rasterSrc) {
    return (
      <img
        src={rasterSrc}
        srcSet={raster
          .map((w) => `${svgRasterUrl(imageData.id, w)} ${w}w`)
          .join(", ")}
        sizes={sizes}
        alt={resolvedAlt}
        {...renderSize(width, height, assetWidth, assetHeight)}
        className={className}
        loading={priority ? "eager" : (loading ?? "lazy")}
        fetchPriority={priority ? "high" : undefined}
      />
    );
  }

  return (
    <ImageWrapper
      {...props}
      {...imageData}
      // The caller's render size wins over the asset's original dimensions,
      // which would otherwise build a full-size srcset for small images.
      {...renderSize(width, height, assetWidth, assetHeight)}
      className={className}
      // Only pass `loading` when set: an explicit `undefined` overrides
      // sanity-image's `lazy` default and makes every image load eagerly.
      {...(priority
        ? { loading: "eager" as const, fetchPriority: "high" as const }
        : loading
          ? { loading }
          : {})}
      sizes={sizes}
      alt={resolvedAlt}
      queryParams={{ ...queryParams, q: quality }}
    />
  );
}

export default SanityImage;

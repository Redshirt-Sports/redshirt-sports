import { render, screen } from "@testing-library/react";

import SanityImage, {
  DARK_LOGO_EDGE,
  renderSize,
  svgRasterUrl,
} from "@/components/sanity-image";

const { mockProcessImageData } = vi.hoisted(() => ({
  mockProcessImageData: vi.fn(),
}));

vi.mock("@redshirt-sports/sanity/image", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@redshirt-sports/sanity/image")>();
  return {
    ...actual,
    processImageData: mockProcessImageData,
  };
});

vi.mock("sanity-image", () => ({
  SanityImage: (props: {
    alt?: string;
    width?: number;
    height?: number;
    loading?: string;
    fetchPriority?: string;
    className?: string;
  }) => (
    <img
      alt={props.alt ?? ""}
      width={props.width}
      height={props.height}
      data-loading={props.loading}
      // sanity-image defaults to lazy only when no `loading` key is passed.
      data-has-loading-key={String(Object.hasOwn(props, "loading"))}
      data-fetch-priority={props.fetchPriority}
      className={props.className}
      data-testid="sanity-image"
    />
  ),
}));

describe("SanityImage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    mockProcessImageData.mockReset();
  });

  it("returns null for an empty string source", () => {
    const { container } = render(<SanityImage image="" alt="empty" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a plain img tag for string sources", () => {
    render(
      <SanityImage
        image="https://example.com/image.jpg"
        alt="Example"
        width={100}
        height={80}
        priority
        sizes="100vw"
      />,
    );

    const img = screen.getByRole("img", { name: "Example" });
    expect(img).toHaveAttribute("src", "https://example.com/image.jpg");
    expect(img).toHaveAttribute("loading", "eager");
    expect(img).toHaveAttribute("fetchpriority", "high");
  });

  it("renders string sources without alt text or priority hints", () => {
    render(
      <SanityImage
        image="https://example.com/plain.jpg"
        width={120}
        height={90}
        loading="lazy"
      />,
    );

    const img = document.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("alt", "");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).not.toHaveAttribute("fetchpriority");
  });

  it("returns null when processed image data is missing", () => {
    mockProcessImageData.mockReturnValue(null);
    const { container } = render(
      <SanityImage image={{ asset: { _ref: "missing" } } as never} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders the Sanity image wrapper for object sources", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-1",
      alt: "Processed alt",
      width: 400,
      height: 300,
    });

    render(
      <SanityImage
        image={{ asset: { _ref: "image-1" } } as never}
        quality={90}
        className="rounded"
      />,
    );

    expect(screen.getByTestId("sanity-image")).toHaveAttribute(
      "alt",
      "Processed alt",
    );
  });

  it("renders the Sanity image wrapper with priority loading", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-3",
      alt: "Priority alt",
      width: 400,
      height: 300,
    });

    render(
      <SanityImage
        image={{ asset: { _ref: "image-3" } } as never}
        priority
        loading="lazy"
      />,
    );

    const img = screen.getByTestId("sanity-image");
    expect(img).toHaveAttribute("data-loading", "eager");
    expect(img).toHaveAttribute("data-fetch-priority", "high");
  });

  it("defaults plain img sources to lazy loading", () => {
    render(<SanityImage image="https://example.com/x.jpg" alt="X" />);
    expect(screen.getByRole("img", { name: "X" })).toHaveAttribute(
      "loading",
      "lazy",
    );
  });

  it("leaves loading to sanity-image's lazy default when not set", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-4",
      alt: "Logo",
      width: 1000,
      height: 1000,
    });

    render(<SanityImage image={{ asset: { _ref: "image-4" } } as never} />);

    expect(screen.getByTestId("sanity-image")).toHaveAttribute(
      "data-has-loading-key",
      "false",
    );
  });

  it("passes an explicit loading value through", () => {
    mockProcessImageData.mockReturnValue({ id: "image-5", alt: "A" });

    render(
      <SanityImage
        image={{ asset: { _ref: "image-5" } } as never}
        loading="eager"
      />,
    );

    expect(screen.getByTestId("sanity-image")).toHaveAttribute(
      "data-loading",
      "eager",
    );
  });

  it("renders at the requested size, not the asset's original size", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-6",
      alt: "School",
      width: 1000,
      height: 1000,
    });

    render(
      <SanityImage
        image={{ asset: { _ref: "image-6" } } as never}
        width={32}
        height={32}
      />,
    );

    const img = screen.getByTestId("sanity-image");
    expect(img).toHaveAttribute("width", "32");
    expect(img).toHaveAttribute("height", "32");
  });

  it("warns in development when alt text is missing", () => {
    vi.stubEnv("NODE_ENV", "development");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockProcessImageData.mockReturnValue({
      id: "image-2",
      alt: "",
      width: 200,
      height: 100,
    });

    render(<SanityImage image={{ asset: { _ref: "image-2" } } as never} />);

    expect(warnSpy).toHaveBeenCalledWith(
      "[SanityImage] Missing alt text for image: image-2",
    );
    warnSpy.mockRestore();
  });
});

describe("renderSize", () => {
  it("keeps both requested sides", () => {
    expect(renderSize(32, 32, 1000, 500)).toEqual({ width: 32, height: 32 });
  });

  it("derives the missing side from the asset ratio", () => {
    expect(renderSize(200, undefined, 1000, 500)).toEqual({
      width: 200,
      height: 100,
    });
    expect(renderSize(undefined, 100, 1000, 500)).toEqual({
      width: 200,
      height: 100,
    });
  });

  it("keeps a single side when the asset ratio is unknown", () => {
    expect(renderSize(200, undefined, undefined, undefined)).toEqual({
      width: 200,
    });
    expect(renderSize(undefined, 100, 1000, undefined)).toEqual({
      height: 100,
    });
  });

  it("falls back to the asset size when nothing is requested", () => {
    expect(renderSize(undefined, undefined, 1000, 500)).toEqual({
      width: 1000,
      height: 500,
    });
    expect(renderSize(undefined, undefined, undefined, undefined)).toEqual({});
  });
});

describe("SanityImage school logos", () => {
  afterEach(() => {
    mockProcessImageData.mockReset();
  });

  // processImageData is mocked: hand back the id the component asked for.
  function echoIds() {
    mockProcessImageData.mockImplementation((image: { id?: string }) =>
      image?.id ? { id: image.id, alt: image.id } : null,
    );
  }

  it("shows a logo's dark-mode version only in dark mode", () => {
    echoIds();
    render(
      <SanityImage
        image={{ id: "light", dark: { id: "dark" } } as never}
        className="size-7"
        logo
      />,
    );

    const [light, dark] = screen.getAllByTestId("sanity-image");
    expect(light).toHaveAttribute("alt", "light");
    expect(light).toHaveClass("size-7", "dark:hidden");
    expect(light).not.toHaveClass(DARK_LOGO_EDGE);
    expect(dark).toHaveAttribute("alt", "dark");
    expect(dark).toHaveClass("size-7", "hidden", "dark:inline-block");
  });

  it("edges a logo with no dark-mode version in dark mode", () => {
    echoIds();
    render(
      <SanityImage
        image={{ id: "light", dark: null } as never}
        className="size-7"
        logo
      />,
    );

    const images = screen.getAllByTestId("sanity-image");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveClass("size-7", DARK_LOGO_EDGE);
  });

  it("leaves other images alone", () => {
    echoIds();
    render(<SanityImage image={{ id: "photo" } as never} className="w-full" />);

    expect(screen.getByTestId("sanity-image")).toHaveClass("w-full");
    expect(screen.getByTestId("sanity-image")).not.toHaveClass(DARK_LOGO_EDGE);
  });
});

describe("svgRasterUrl", () => {
  it("serves an SVG asset as WebP at the width asked for", () => {
    expect(svgRasterUrl("image-abc123-200x200-svg", 384)).toMatch(
      /\/abc123-200x200\.svg\?fm=webp&w=384$/,
    );
  });

  it("returns null for other assets", () => {
    expect(svgRasterUrl("image-abc123-200x200-png", 384)).toBeNull();
  });
});

describe("SanityImage raster", () => {
  afterEach(() => {
    mockProcessImageData.mockReset();
  });

  it("draws an SVG as a WebP srcset", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-abc123-200x200-svg",
      alt: "Logo",
    });
    render(
      <SanityImage
        image={{ id: "logo" } as never}
        raster={[192, 768]}
        sizes="336px"
      />,
    );

    const img = screen.getByAltText("Logo");
    expect(img).not.toHaveAttribute("data-testid", "sanity-image");
    expect(img.getAttribute("src")).toMatch(/fm=webp&w=768$/);
    expect(img.getAttribute("srcset")).toMatch(
      /fm=webp&w=192 192w, .*fm=webp&w=768 768w$/,
    );
    expect(img).toHaveAttribute("sizes", "336px");
  });

  it("leaves a raster asset to sanity-image", () => {
    mockProcessImageData.mockReturnValue({
      id: "image-abc123-200x200-png",
      alt: "Logo",
    });
    render(<SanityImage image={{ id: "logo" } as never} raster={[768]} />);

    expect(screen.getByTestId("sanity-image")).toBeInTheDocument();
  });
});

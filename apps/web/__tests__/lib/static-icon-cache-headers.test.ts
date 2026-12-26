import {
  STATIC_ICON_CACHE_CONTROL,
  staticIconCacheHeaders,
} from "@/lib/static-icon-cache-headers";

describe("staticIconCacheHeaders", () => {
  it("sets long-lived cache control on favicon and related icon routes", () => {
    const headers = staticIconCacheHeaders();
    const sources = headers.map((entry) => entry.source);

    expect(sources).toEqual([
      "/favicon.ico",
      "/apple-icon.png",
      "/apple-touch-icon.png",
      "/apple-touch-icon-precomposed.png",
      "/icon1.png",
      "/icon2.png",
      "/icons/:path*",
    ]);

    for (const entry of headers) {
      expect(entry.headers).toEqual([
        {
          key: "Cache-Control",
          value: STATIC_ICON_CACHE_CONTROL,
        },
      ]);
    }

    expect(STATIC_ICON_CACHE_CONTROL).toMatch(/max-age=604800/);
    expect(STATIC_ICON_CACHE_CONTROL).toMatch(/stale-while-revalidate=86400/);
  });
});

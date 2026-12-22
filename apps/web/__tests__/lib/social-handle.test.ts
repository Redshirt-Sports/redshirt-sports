import { socialHandle } from "@/features/teams/social-handle";

describe("socialHandle", () => {
  it("returns the last path segment with an @ prefix", () => {
    expect(socialHandle("https://x.com/redshirtsports")).toBe(
      "@redshirtsports",
    );
  });

  it("keeps handles that already include an @ prefix", () => {
    expect(socialHandle("https://x.com/@alabama")).toBe("@alabama");
  });

  it("returns the hostname when no path segment exists", () => {
    expect(socialHandle("https://www.example.com/")).toBe("example.com");
  });

  it("returns the original value for invalid URLs", () => {
    expect(socialHandle("not-a-url")).toBe("not-a-url");
  });
});

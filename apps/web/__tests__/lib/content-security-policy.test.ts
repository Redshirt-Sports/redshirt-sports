import {
  clerkFrontendApi,
  contentSecurityPolicy,
} from "@/lib/content-security-policy";

const key = (host: string) =>
  `pk_live_${Buffer.from(`${host}$`).toString("base64")}`;

describe("clerkFrontendApi", () => {
  it("reads the host out of the publishable key", () => {
    expect(clerkFrontendApi(key("clerk.example.com"))).toBe(
      "https://clerk.example.com",
    );
  });

  it("is undefined for a missing key or one that isn't a host", () => {
    expect(clerkFrontendApi(undefined)).toBeUndefined();
    expect(clerkFrontendApi(key("a.com; script-src *"))).toBeUndefined();
  });
});

describe("contentSecurityPolicy", () => {
  const policy = (isDev: boolean) =>
    contentSecurityPolicy({
      isDev,
      clerkOrigins: ["https://clerk.example.com"],
      frameAncestors: ["https://studio.example.com"],
    });
  const directive = (text: string, name: string) =>
    text.split("; ").find((part) => part.startsWith(`${name} `));

  it("allows eval and dev sockets only in development", () => {
    expect(policy(true)).toContain("'unsafe-eval'");
    expect(directive(policy(true), "connect-src")).toContain(" ws:");
    expect(policy(false)).not.toContain("'unsafe-eval'");
    expect(directive(policy(false), "connect-src")).not.toContain(" ws:");
  });

  it("names every host a page may talk to", () => {
    const connect = directive(policy(false), "connect-src");
    expect(connect?.split(" ")).not.toContain("*");
    expect(connect).toContain("https://clerk.example.com");
    expect(connect).toContain("https://p.redshirtsports.com");
    expect(directive(policy(false), "object-src")).toBe("object-src 'none'");
    expect(directive(policy(false), "frame-ancestors")).toBe(
      "frame-ancestors 'self' https://studio.example.com",
    );
  });
});

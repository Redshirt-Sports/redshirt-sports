import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/**
 * Every kind of page, checked by axe against WCAG 2.2 A/AA and its
 * best-practice rules, in both themes and at both ends of the layout. Axe
 * finds missing names, low contrast, broken ARIA and boxes a keyboard can't
 * scroll. It can't tell whether a name makes sense, so read new UI aloud too.
 */

const PATHS = [
  "/",
  "/about",
  "/contact",
  "/search",
  "/search?q=montana",
  "/sign-in",
  "/college/news",
  "/college/teams",
  "/transfer-portal",
  "/transfer-portal/submit",
  "/rankings/methodology",
  "/ratings/methodology",
  "/college/football/news",
  "/college/football/rankings",
  "/college/football/rankings/fcs",
  "/college/football/rankings/fcs/2026/11/ballots",
  "/college/football/rankings/fcs/2026/11/ballots/by-voter",
  "/college/football/rankings/fcs/history",
  "/college/football/rankings/fcs/voters",
  "/college/football/ratings/fcs",
  "/college/football/ratings/fcs/accuracy",
  "/college/football/playoffs/fcs/2026",
  "/college/football/playoffs/fcs/builder",
  "/college/football/bowls",
  "/college/football/transfer-portal",
  "/this-page-does-not-exist",
];

/** Pages whose address depends on the data: the first link that matches. */
const LINKED = [
  { name: "an article", from: "/college/football/news", href: /^\/[^/]+$/ },
  {
    name: "a team page",
    from: "/college/teams",
    href: /^\/college\/teams\/[^/]+$/,
  },
  { name: "a person page", from: "/about", href: /^\/people\/[^/]+$/ },
  {
    name: "a player page",
    from: "/college/football/transfer-portal",
    href: /^\/players\/[^/]+$/,
  },
];

async function expectAccessible(page: Page, path: string) {
  await page.goto(path);
  // Not "networkidle": live content keeps a connection open. Streamed parts
  // have arrived once no placeholder is left.
  await expect(page.locator("[aria-busy='true']")).toHaveCount(0, {
    timeout: 30_000,
  });
  // The sign-in form is drawn by Clerk's script once it loads.
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  // The dev server's own overlay isn't part of the site.
  const { violations } = await new AxeBuilder({ page })
    .exclude("nextjs-portal")
    .analyze();
  expect(
    violations.map(({ id, help, nodes }) => ({
      id,
      help,
      nodes: nodes.map((node) => `${node.target}: ${node.failureSummary}`),
    })),
  ).toEqual([]);
}

for (const { name, width, colorScheme } of [
  { name: "laptop, light", width: 1366, colorScheme: "light" as const },
  { name: "phone, dark", width: 390, colorScheme: "dark" as const },
]) {
  test.describe(`accessible: ${name}`, () => {
    test.use({
      viewport: { width, height: 900 },
      colorScheme,
      // Text still fading in would be measured at its faded contrast.
      contextOptions: { reducedMotion: "reduce" },
    });

    for (const path of PATHS) {
      test(path, async ({ page }) => {
        await expectAccessible(page, path);
      });
    }

    for (const { name: kind, from, href } of LINKED) {
      test(kind, async ({ page }) => {
        // Player pages 404 until the portal is public.
        test.skip(
          kind === "a player page" && process.env.PORTAL_PUBLIC !== "true",
          "player pages are hidden while PORTAL_PUBLIC is off",
        );
        await page.goto(from);
        let path: string | undefined;
        await expect
          .poll(async () => {
            const hrefs = await page
              .locator("main a[href^='/']")
              .evaluateAll((links) =>
                links.map((link) => link.getAttribute("href") ?? ""),
              );
            path = hrefs.find((candidate) => href.test(candidate));
            return path;
          })
          .toBeTruthy();
        await expectAccessible(page, path as string);
      });
    }
  });
}

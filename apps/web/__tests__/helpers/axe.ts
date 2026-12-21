import axe from "axe-core";

/**
 * What axe finds wrong with rendered markup: missing names, broken ARIA, bad
 * list or table structure. Colors and layout need a real browser, so those
 * are checked by `e2e/accessibility.spec.ts`.
 */
export async function accessibilityIssues(container: Element) {
  const { violations } = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
      // A component on its own isn't a page with landmarks.
      region: { enabled: false },
      "landmark-no-duplicate-banner": { enabled: false },
      "landmark-unique": { enabled: false },
    },
  });
  return violations.flatMap(({ id, nodes }) =>
    nodes.map((node) => `${id}: ${node.html}`),
  );
}

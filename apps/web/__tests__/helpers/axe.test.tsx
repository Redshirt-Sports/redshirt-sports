import { render } from "@testing-library/react";

import { accessibilityIssues } from "@/__tests__/helpers/axe";

describe("accessibilityIssues", () => {
  it("names each broken element", async () => {
    const { container } = render(
      <div>
        <button type="button" />
        <a href="/about">About</a>
      </div>,
    );
    expect(await accessibilityIssues(container)).toEqual([
      expect.stringContaining("button-name"),
    ]);
  });
});

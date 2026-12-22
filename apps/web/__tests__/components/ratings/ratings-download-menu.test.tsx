import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { accessibilityIssues } from "@/__tests__/helpers/axe";
import { RatingsDownloadMenu } from "@/features/ratings/components/ratings-download-menu";

// Uses the real menu: a label outside its group throws only once it opens.
describe("RatingsDownloadMenu", () => {
  it("opens and links every download, grouped by week and season", async () => {
    render(
      <RatingsDownloadMenu
        weekLabel="2025 Week 5"
        year={2025}
        csvHref="/week.csv"
        jsonHref="/week.json"
        seasonHref="/season.xlsx"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /download/i }));

    expect(await screen.findAllByRole("menuitem")).toHaveLength(3);
    expect(
      screen.getByRole("group", { name: "2025 Week 5" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "2025 season" }),
    ).toBeInTheDocument();
    expect(await accessibilityIssues(document.body)).toEqual([]);
  });
});

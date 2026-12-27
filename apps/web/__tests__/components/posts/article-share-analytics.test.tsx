import { fireEvent, render, screen } from "@testing-library/react";

const { mockCapture, mockShareLink } = vi.hoisted(() => ({
  mockCapture: vi.fn(),
  mockShareLink: vi.fn(),
}));

vi.mock("@redshirt-sports/analytics", () => ({
  analytics: { capture: mockCapture },
}));
vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: () => "https://redshirtsports.com",
}));
vi.mock("@/lib/share-link", () => ({ shareLink: mockShareLink }));

import { ArticleShareToolbar } from "@/features/articles/components/article-share";

it("shares the article's address and tracks the click", () => {
  render(<ArticleShareToolbar slug="big-game" title="Big Game" />);
  fireEvent.click(screen.getByRole("button", { name: "Share" }));

  expect(mockCapture).toHaveBeenCalledWith("share_clicked", {
    method: "native_share",
    slug: "big-game",
  });
  expect(mockShareLink).toHaveBeenCalledWith({
    url: "https://redshirtsports.com/big-game",
    title: "Big Game",
  });
});

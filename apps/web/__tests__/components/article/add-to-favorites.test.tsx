import { render, screen } from "@testing-library/react";

import {
  AddToFavoritesCallout,
  AddToFavoritesLink,
  googleFavoritesUrl,
} from "@/features/articles/components/add-to-favorites";

vi.mock("@/lib/get-base-url", () => ({
  getSiteEmailDomain: () => "redshirtsports.com",
}));

describe("googleFavoritesUrl", () => {
  it("opens Google's favorites tool on the site's bare domain", () => {
    expect(googleFavoritesUrl()).toBe(
      "https://www.google.com/preferences/favorites?q=redshirtsports.com",
    );
  });

  it("encodes the domain it's given", () => {
    expect(googleFavoritesUrl("a b.com")).toBe(
      "https://www.google.com/preferences/favorites?q=a%20b.com",
    );
  });
});

describe("AddToFavoritesLink", () => {
  it("says Add to favorites and opens Google in a new tab", () => {
    render(<AddToFavoritesLink className="extra" />);
    const link = screen.getByRole("link", { name: /add to favorites/i });
    expect(link).toHaveAttribute(
      "href",
      "https://www.google.com/preferences/favorites?q=redshirtsports.com",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(link).toHaveClass("extra");
    expect(link).toHaveAccessibleName(
      "Add to favorites on Google (opens in a new tab)",
    );
  });
});

describe("AddToFavoritesLink icon", () => {
  it("shows the Google logo from settings at a fixed size", () => {
    const { container } = render(
      <AddToFavoritesLink iconUrl="https://cdn.sanity.io/google-g.svg" />,
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://cdn.sanity.io/google-g.svg");
    expect(img).toHaveAttribute("width", "16");
    expect(img).toHaveAttribute("height", "16");
    expect(img).toHaveAttribute("alt", "");
    expect(container.querySelector("svg")).toBeNull();
  });

  it("falls back to a star when settings have no logo", () => {
    const { container } = render(<AddToFavoritesLink iconUrl={null} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("AddToFavoritesCallout", () => {
  it("explains favoriting next to the button", () => {
    const { container } = render(
      <AddToFavoritesCallout iconUrl="https://cdn.sanity.io/google-g.svg" />,
    );
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://cdn.sanity.io/google-g.svg",
    );
    expect(
      screen.getByRole("complementary", {
        name: "Follow Redshirt Sports on Google",
      }),
    ).toHaveTextContent("Top Stories");
    expect(
      screen.getByRole("link", { name: /add to favorites/i }),
    ).toBeInTheDocument();
  });
});

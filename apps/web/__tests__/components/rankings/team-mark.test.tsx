import { render, screen } from "@testing-library/react";

import { DARK_LOGO_EDGE } from "@/components/sanity-image";
import { TeamMark } from "@/features/rankings/components/team-mark";

vi.mock("@redshirt-sports/sanity/image", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@redshirt-sports/sanity/image")>();
  return {
    ...actual,
    processImageData: (image: { asset: { _ref: string } }) => ({
      id: image.asset._ref,
      alt: "",
      width: 100,
      height: 100,
    }),
  };
});

vi.mock("sanity-image", () => ({
  SanityImage: (props: { id: string; className?: string; alt?: string }) => (
    <img
      alt={props.alt ?? ""}
      className={props.className}
      data-id={props.id}
      data-testid="logo"
    />
  ),
}));

const plain = { asset: { _ref: "image-light" } };
const withDark = { ...plain, dark: { asset: { _ref: "image-dark" } } };

describe("TeamMark", () => {
  it("gives a logo the dark-mode edge on the page background", () => {
    render(<TeamMark image={plain} shortName="Montana" />);
    expect(screen.getByTestId("logo").className).toContain(DARK_LOGO_EDGE);
  });

  it("draws a logo on a white tile with no filter and no dark version", () => {
    render(<TeamMark image={withDark} shortName="Montana" onWhite />);
    const logos = screen.getAllByTestId("logo");
    expect(logos).toHaveLength(1);
    expect(logos[0]!.dataset.id).toBe("image-light");
    expect(logos[0]!.className).not.toContain("drop-shadow");
  });

  it("keeps both versions on the page background", () => {
    render(<TeamMark image={withDark} shortName="Montana" />);
    expect(
      screen.getAllByTestId("logo").map((logo) => logo.dataset.id),
    ).toEqual(["image-light", "image-dark"]);
  });
});

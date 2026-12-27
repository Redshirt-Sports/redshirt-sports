import { render, screen } from "@testing-library/react";

import { ClassChip, SchoolMark } from "@/features/portal/components/marks";

vi.mock("@/features/rankings/components/team-mark", () => ({
  TeamMark: (props: { shortName: string; name: string; size: string }) => (
    <span
      data-testid="logo"
      data-short={props.shortName}
      data-name={props.name}
      data-size={props.size}
    />
  ),
}));

describe("SchoolMark", () => {
  it("sizes the logo to the circle, whatever size the circle is", () => {
    render(
      <SchoolMark
        className="size-16"
        view={{
          key: "x",
          name: "Montana",
          school: {
            name: "Montana",
            shortName: "Montana",
            abbreviation: null,
            slug: null,
            image: { asset: { _ref: "image-a" } },
          },
        }}
      />,
    );
    const logo = screen.getByTestId("logo");
    expect(logo).toHaveAttribute("data-size", "fill");
    expect(logo.parentElement).toHaveClass("size-[68%]");
  });

  it("draws the logo, naming it by whatever the school row has", () => {
    render(
      <SchoolMark
        view={{
          key: "x",
          name: "Montana",
          school: {
            name: null,
            shortName: null,
            abbreviation: null,
            slug: null,
            image: { asset: { _ref: "image-a" } },
          },
        }}
        ring
      />,
    );
    expect(screen.getByTestId("logo")).toHaveAttribute("data-short", "Montana");
    expect(screen.getByTestId("logo")).toHaveAttribute("data-name", "Montana");
  });

  it("draws initials for a school without a logo", () => {
    const { container, rerender } = render(
      <SchoolMark
        view={{
          key: "x",
          name: "Montana",
          school: {
            name: "University of Montana",
            shortName: "Montana",
            abbreviation: "um",
            slug: "montana",
            image: null,
          },
        }}
        faded
      />,
    );
    expect(container).toHaveTextContent("UM");
    rerender(
      <SchoolMark
        view={{ key: "name:Carroll", name: "Carroll College", school: null }}
      />,
    );
    expect(container).toHaveTextContent("CARR");
    rerender(<SchoolMark view={null} />);
    expect(screen.getByTitle("Undecided")).toHaveTextContent("?");
  });
});

describe("ClassChip", () => {
  it("shows the short class and reads out the long one", () => {
    render(<ClassChip code="R-Jr" />);
    expect(
      screen.getByRole("img", { name: "Redshirt Junior" }),
    ).toHaveTextContent("R-Jr");
  });

  it("reads out a class it doesn't know as written", () => {
    render(<ClassChip code="5th" />);
    expect(screen.getByRole("img", { name: "5th" })).toBeInTheDocument();
  });
});

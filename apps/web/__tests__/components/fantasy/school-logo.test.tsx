vi.mock("@/components/sanity-image", () => ({
  default: ({ image, alt }: { image: unknown; alt: string }) => (
    <img alt={alt} data-image={JSON.stringify(image)} />
  ),
}));

import { render, screen } from "@testing-library/react";

import { SchoolLogo } from "@/features/fantasy/components/school-logo";

describe("school logo", () => {
  it("shows the logo, with its dark-mode version when there is one", () => {
    const { container, rerender } = render(
      <SchoolLogo logo="image-a" school="Montana" size="md" />,
    );
    expect(container.firstElementChild).toHaveClass("size-8");
    expect(screen.getByAltText("Montana logo")).toHaveAttribute(
      "data-image",
      JSON.stringify({ id: "image-a" }),
    );
    rerender(<SchoolLogo logo="image-a" logoDark="image-b" school="Montana" />);
    expect(container.firstElementChild).toHaveClass("size-6");
    expect(screen.getByAltText("Montana logo")).toHaveAttribute(
      "data-image",
      JSON.stringify({ id: "image-a", dark: { id: "image-b" } }),
    );
  });

  it("keeps the same box without a logo or a school", () => {
    for (const props of [
      { logo: null, school: "Montana" },
      { logo: "image-a", school: null },
    ]) {
      const { container, unmount } = render(<SchoolLogo {...props} />);
      expect(screen.queryByRole("img")).toBeNull();
      expect(container.firstElementChild).toHaveClass("size-6");
      expect(container.querySelector("[aria-hidden]")).not.toBeNull();
      unmount();
    }
  });
});

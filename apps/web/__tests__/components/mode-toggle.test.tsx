import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ModeToggle } from "@/components/mode-toggle";

const { mockSetTheme, mockTheme } = vi.hoisted(() => ({
  mockSetTheme: vi.fn(),
  mockTheme: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: mockTheme(), setTheme: mockSetTheme }),
}));

describe("ModeToggle", () => {
  beforeEach(() => {
    mockSetTheme.mockReset();
  });

  it.each([
    ["Light", "dark"],
    ["Dark", "light"],
    ["System", "light"],
  ])("switches to %s", async (name, from) => {
    mockTheme.mockReturnValue(from);
    const user = userEvent.setup();
    render(<ModeToggle />);
    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    await user.click(screen.getByRole("menuitemradio", { name }));
    expect(mockSetTheme).toHaveBeenCalledWith(name.toLowerCase());
  });

  it("marks the theme in use, and System before one is picked", async () => {
    mockTheme.mockReturnValue(undefined);
    const user = userEvent.setup();
    render(<ModeToggle />);
    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(
      screen.getByRole("menuitemradio", { name: "System" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("menuitemradio", { name: "Light" }),
    ).toHaveAttribute("aria-checked", "false");
  });
});

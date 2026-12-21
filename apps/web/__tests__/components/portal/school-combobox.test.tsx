import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { SchoolCombobox } from "@/features/portal/components/school-combobox";

const options = [
  { key: "boise", name: "Boise State", school: null, levelIds: [] },
  { key: "montana", name: "Montana", school: null, levelIds: [] },
];

describe("SchoolCombobox", () => {
  it("shows the pick, offers every school, and clears back to all", async () => {
    const onChange = vi.fn();
    const onOpen = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <SchoolCombobox
        options={options}
        value="montana"
        onChange={onChange}
        onOpen={onOpen}
      />,
    );
    expect(screen.getByRole("button", { name: /^School: / })).toHaveTextContent(
      "Montana",
    );
    await user.click(screen.getByRole("button", { name: /^School: / }));
    expect(onOpen).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("option", { name: /All schools/ }));
    expect(onChange).toHaveBeenLastCalledWith("");

    rerender(<SchoolCombobox options={options} value="" onChange={onChange} />);
    expect(screen.getByRole("button", { name: /^School: / })).toHaveTextContent(
      "All schools",
    );
    await user.click(screen.getByRole("button", { name: /^School: / }));
    await user.click(screen.getByRole("option", { name: /Boise State/ }));
    expect(onChange).toHaveBeenLastCalledWith("boise");

    // Escape closes it without picking anything.
    await user.click(screen.getByRole("button", { name: /^School: / }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("names a pick that isn't in the list yet", () => {
    render(<SchoolCombobox options={[]} value="gone" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: /^School: / })).toHaveTextContent(
      "Selected school",
    );
  });

  it.each([
    { device: "phone", coarse: true },
    { device: "desktop", coarse: false },
  ])(
    "opens as a popover on a $device, focusing the search only without touch",
    async ({ coarse }) => {
      vi.spyOn(window, "matchMedia").mockImplementation(
        (query) =>
          ({
            matches: coarse,
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
          }) as unknown as MediaQueryList,
      );
      const user = userEvent.setup();
      render(<SchoolCombobox options={options} value="" onChange={() => {}} />);
      await user.click(screen.getByRole("button", { name: /^School: / }));

      const search = screen.getByRole("combobox", { name: "Find a school" });
      expect(search.closest("[data-presentation]")).toHaveAttribute(
        "data-presentation",
        "popover",
      );
      expect(document.activeElement === search).toBe(!coarse);
      vi.restoreAllMocks();
    },
  );
});

import { render, screen } from "@testing-library/react";

import { NativeSelect } from "../native-select";

describe("NativeSelect", () => {
  it("is a real select that submits with its form", () => {
    const { container } = render(
      <form>
        <NativeSelect name="pos" aria-label="Position" defaultValue="RB">
          <option value="QB">QB</option>
          <option value="RB">RB</option>
        </NativeSelect>
      </form>,
    );
    const select = screen.getByRole("combobox", { name: "Position" });
    expect(select).toHaveAttribute("data-size", "default");
    expect(new FormData(container.querySelector("form")!).get("pos")).toBe(
      "RB",
    );
  });

  it("sizes the wrapper and keeps a minimum width", () => {
    const { container } = render(
      <NativeSelect size="sm" className="w-44" aria-label="Drop">
        <option>No drop</option>
      </NativeSelect>,
    );
    const wrapper = container.firstElementChild!;
    expect(wrapper).toHaveClass("min-w-24", "w-44");
    expect(screen.getByRole("combobox")).toHaveAttribute("data-size", "sm");
  });
});

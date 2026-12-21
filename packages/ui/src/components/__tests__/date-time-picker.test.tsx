import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  DatePicker,
  DateTimePicker,
  formatTime,
  parseTime,
} from "../date-time-picker";

describe("parseTime", () => {
  it.each([
    ["2:30 PM", "14:30"],
    ["2:30pm", "14:30"],
    ["2:30 p.m.", "14:30"],
    ["230p", "14:30"],
    ["2 pm", "14:00"],
    ["12 PM", "12:00"],
    ["12:15 am", "00:15"],
    ["11:59 PM", "23:59"],
    ["14:30", "14:30"],
    ["1430", "14:30"],
    ["9:05", "09:05"],
    ["0:00", "00:00"],
  ])("reads %j as %s", (typed, time) => {
    expect(parseTime(typed)).toBe(time);
  });

  it.each(["", "noon", "13 pm", "0 am", "24:00", "2:60", "2:3"])(
    "refuses %j",
    (typed) => {
      expect(parseTime(typed)).toBeNull();
    },
  );
});

describe("formatTime", () => {
  it("shows a 12-hour time", () => {
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatTime("09:30")).toBe("9:30 AM");
    expect(formatTime("12:00")).toBe("12:00 PM");
    expect(formatTime("23:45")).toBe("11:45 PM");
  });
});

describe("DateTimePicker", () => {
  it("shows the day and time of a wall-clock value", () => {
    render(<DateTimePicker value="2026-11-28T14:00" onChange={() => {}} />);
    expect(
      screen.getByRole("button", { name: "Date: Sat, Nov 28" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Time")).toHaveValue("2:00 PM");
  });

  it("keeps the time disabled until a day is picked", () => {
    render(<DateTimePicker value={null} onChange={() => {}} />);
    expect(
      screen.getByRole("button", { name: "Date: Pick a date" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Time")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Clear date" })).toBeNull();
  });

  it("picks a day with the default time, then keeps the chosen time", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DateTimePicker value={null} onChange={onChange} defaultTime="14:00" />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Date: Pick a date" }),
    );
    await userEvent.click(
      screen.getAllByRole("gridcell", { name: /\b15, \d{4}$/ })[0]!,
    );
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-15T14:00$/),
    );

    rerender(<DateTimePicker value="2026-11-28T14:00" onChange={onChange} />);
    const time = screen.getByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "7:30 pm{Enter}");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-28T19:30");
  });

  it("puts back the time it had when what's typed isn't a time", async () => {
    const onChange = vi.fn();
    render(<DateTimePicker value="2026-11-28T14:00" onChange={onChange} />);
    const time = screen.getByLabelText("Time");
    await userEvent.clear(time);
    await userEvent.type(time, "noon");
    expect(time).toHaveAttribute("aria-invalid", "true");
    fireEvent.blur(time);
    expect(time).toHaveValue("2:00 PM");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clears the value", async () => {
    const onChange = vi.fn();
    render(<DateTimePicker value="2026-11-28T14:00" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Clear date" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe("DateTimePicker without clearing", () => {
  it("hides the clear button", () => {
    render(
      <DateTimePicker
        value="2026-11-28T14:00"
        onChange={() => {}}
        clearable={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "Clear date" })).toBeNull();
  });
});

describe("DatePicker", () => {
  it("shows the picked day and returns a calendar day", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DatePicker value={null} onChange={onChange} label="Posted" />,
    );
    expect(
      screen.getByRole("button", { name: "Posted: Pick a date" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Posted: Pick a date" }),
    );
    await userEvent.click(
      screen.getAllByRole("gridcell", { name: /\b15, \d{4}$/ })[0]!,
    );
    expect(onChange).toHaveBeenLastCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-15$/),
    );

    rerender(
      <DatePicker value="2026-11-28" onChange={onChange} label="Posted" />,
    );
    expect(
      screen.getByRole("button", { name: "Posted: Sat, Nov 28" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear posted" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

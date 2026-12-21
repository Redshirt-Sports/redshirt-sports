import {
  formatKickoff,
  formatWeekRange,
} from "@/features/fantasy/fantasy-format";

describe("fantasy formatting", () => {
  it("shows kickoffs in Eastern time, or TBA", () => {
    expect(formatKickoff(new Date("2026-09-05T23:00:00Z"))).toBe(
      "Sat 7:00 PM ET",
    );
    expect(formatKickoff(null)).toBe("Time TBA");
  });

  it("ends a week on the Monday before the next one starts", () => {
    expect(
      formatWeekRange(
        new Date("2026-09-01T04:00:00Z"),
        new Date("2026-09-08T04:00:00Z"),
      ),
    ).toBe("Sep 1 – Sep 7");
  });
});

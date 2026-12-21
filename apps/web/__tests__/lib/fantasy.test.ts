import {
  formatDateTime,
  formatKickoff,
  formatWeekRange,
  positionParam,
  snakeOverall,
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

describe("draft and season display helpers", () => {
  it("formats a moment in Eastern time", () => {
    expect(formatDateTime(new Date("2027-08-29T23:00:00Z"))).toBe(
      "Sun, Aug 29, 7:00 PM ET",
    );
  });

  it("reads a position filter from the URL", () => {
    expect(positionParam("WR")).toBe("WR");
    expect(positionParam("OL")).toBeUndefined();
    expect(positionParam(undefined)).toBeUndefined();
  });

  it("numbers the board in snake order", () => {
    expect([0, 1, 2].map((team) => snakeOverall(1, team, 3))).toEqual([
      1, 2, 3,
    ]);
    expect([0, 1, 2].map((team) => snakeOverall(2, team, 3))).toEqual([
      6, 5, 4,
    ]);
  });
});

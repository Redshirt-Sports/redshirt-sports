import {
  fakeWirePage,
  wireData,
  wireRow,
} from "@/__tests__/helpers/portal-wire";
import {
  activeFilterCount,
  appendWirePage,
  chainCaption,
  EMPTY_FILTERS,
  eligibilityChoices,
  eligibilitySummary,
  filtersFromSearch,
  filtersToSearch,
  formatClass,
  formatHeight,
  formatSize,
  formatWireDate,
  groupWirePlayers,
  levelOptions,
  playerName,
  playerOrigin,
  positionGroups,
  schoolOptionsAt,
  schoolView,
  share,
  statusTab,
  statusTabs,
  yearCount,
  yearsLeft,
} from "@/features/portal/components/wire-format";

describe("wire formatting", () => {
  it("formats dates in one zone, sizes, classes, and years left", () => {
    // 2 AM UTC is still the previous evening in New York.
    expect(formatWireDate("2026-01-06T02:00:00.000Z")).toBe("Jan 5, 2026");
    expect(formatWireDate("2026-01-06T02:00:00.000Z", true)).toBe("Jan 5");
    expect(formatHeight(77)).toBe(`6'5"`);
    expect(formatHeight(undefined)).toBeNull();
    expect(formatSize(wireRow({ heightIn: 74, weightLb: 215 }))).toBe(
      `6'2" / 215`,
    );
    expect(formatSize(wireRow({ weightLb: 215 }))).toBe("215");
    expect(formatSize(wireRow())).toBeNull();
    expect(formatClass("RS-JR")).toBe("R-Jr");
    expect(formatClass("GR")).toBe("Gr");
    expect(formatClass(undefined)).toBeNull();
    expect(playerName(wireRow({ suffix: "Jr." }))).toBe("Jalen Brooks Jr.");
  });

  it("names schools by slug, id, or free text", () => {
    const data = wireData([]);
    expect(schoolView(data, { schoolId: "montana" })).toMatchObject({
      key: "montana",
      name: "Montana",
    });
    expect(schoolView(data, { schoolId: "boise" })).toMatchObject({
      key: "boise-state",
      name: "Boise State University",
    });
    expect(schoolView(data, { schoolId: "gone" })).toEqual({
      key: "gone",
      name: "Unknown school",
      school: null,
    });
    expect(schoolView(data, { schoolName: "Carroll College" })).toEqual({
      key: "name:Carroll College",
      name: "Carroll College",
      school: null,
    });
    expect(schoolView(data, {})).toBeNull();
    expect(schoolView(data, undefined)).toBeNull();
  });

  it("says where a player is from: high school and hometown", () => {
    expect(
      playerOrigin(
        wireRow({
          highSchoolName: "Sentinel",
          hometownCity: "Missoula",
          hometownState: "MT",
        }),
      ),
    ).toBe("Sentinel (Missoula, MT)");
    expect(
      playerOrigin(wireRow({ hometownCity: "Calgary", hometownState: "AB" })),
    ).toBe("Calgary, AB");
    expect(playerOrigin(wireRow({ highSchoolName: "Sentinel" }))).toBe(
      "Sentinel",
    );
    expect(playerOrigin(wireRow())).toBeNull();
  });

  it("puts the high school in its own town, not the hometown", () => {
    const row = {
      highSchoolName: "Mt. Lebanon",
      highSchoolCity: "Pittsburgh",
      highSchoolState: "PA",
    };
    expect(playerOrigin(wireRow(row))).toBe("Mt. Lebanon (Pittsburgh, PA)");
    expect(
      playerOrigin(
        wireRow({ ...row, hometownCity: "Pittsburgh", hometownState: "pa" }),
      ),
    ).toBe("Mt. Lebanon (Pittsburgh, PA)");
    expect(
      playerOrigin(
        wireRow({
          ...row,
          hometownCity: "Lotzwil",
          hometownState: "Switzerland",
        }),
      ),
    ).toBe("Lotzwil, Switzerland");
  });

  it("captions the new school's tile only when it needs saying", () => {
    expect(chainCaption(wireRow({ status: "withdrawn" }))).toBe("Returning");
    expect(chainCaption(wireRow({ status: "signed" }))).toBe("Signed");
    expect(chainCaption(wireRow({ status: "enrolled" }))).toBe("Enrolled");
    // A grad transfer's cap sits by their name, not under the tile.
    expect(chainCaption(wireRow({ isGradTransfer: true }))).toBeNull();
    expect(chainCaption(wireRow({ status: "committed" }))).toBeNull();
  });
});

describe("levels and schools", () => {
  it("nests subdivisions under their division", () => {
    expect(levelOptions(wireData([]).levels)).toEqual([
      { slug: "naia", name: "NAIA", nested: false },
      { slug: "d1", name: "NCAA DI", nested: false },
      { slug: "fbs", name: "FBS", nested: true },
      { slug: "fcs", name: "FCS", nested: true },
    ]);
    expect(
      levelOptions({ fcs: { name: "FCS", slug: "fcs", parentId: "gone" } }),
    ).toEqual([{ slug: "fcs", name: "FCS", nested: false }]);
  });

  it("narrows the school filter to a level's schools", () => {
    const { levels } = wireData([]);
    const options = [
      {
        key: "boise-state",
        name: "Boise State",
        school: null,
        levelIds: ["d1", "fbs"],
      },
      {
        key: "name:Carroll College",
        name: "Carroll College",
        school: null,
        levelIds: ["naia"],
      },
      {
        key: "montana",
        name: "Montana",
        school: null,
        levelIds: ["d1", "fcs"],
      },
    ];
    expect(schoolOptionsAt(options, levels, "")).toBe(options);
    expect(
      schoolOptionsAt(options, levels, "fbs").map((option) => option.key),
    ).toEqual(["boise-state"]);
    expect(
      schoolOptionsAt(options, levels, "d1").map((option) => option.key),
    ).toEqual(["boise-state", "montana"]);
    expect(schoolOptionsAt(options, levels, "nope")).toEqual([]);
  });
});

describe("position groups", () => {
  it("splits football by side, and keeps a new position", () => {
    const groups = positionGroups("football", [
      { code: "QB", label: "Quarterback" },
      { code: "CB", label: "Cornerback" },
      { code: "XX", label: "Something New" },
    ]);
    expect(groups).toEqual([
      { label: "Offense", positions: [{ code: "QB", label: "Quarterback" }] },
      { label: "Defense", positions: [{ code: "CB", label: "Cornerback" }] },
      { label: null, positions: [{ code: "XX", label: "Something New" }] },
    ]);
  });

  it("leaves a small sport's positions in one list", () => {
    const positions = [{ code: "PG", label: "Point Guard" }];
    expect(positionGroups("basketball", positions)).toEqual([
      { label: null, positions },
    ]);
  });
});

describe("filters in the URL", () => {
  it("round-trips, ignores junk, and caps length", () => {
    const filters = {
      q: "brooks",
      status: "committed" as const,
      position: ["QB", "WR"],
      level: "fcs",
      school: "montana",
      playerClass: "SO",
      gradTransfer: true,
      eligibility: [2, 4],
      sort: "name" as const,
      page: 3,
    };
    const search = filtersToSearch(filters);
    expect(search).toBe(
      "?status=committed&q=brooks&division=fcs&school=montana&class=SO&pos=QB&pos=WR&grad=1&elig=2&elig=4&sort=name&page=3",
    );
    expect(filtersFromSearch(search)).toEqual(filters);
    expect(filtersToSearch(EMPTY_FILTERS)).toBe("");
    expect(
      filtersFromSearch(
        `?status=nope&sort=up&page=-2&grad=yes&q=${"x".repeat(200)}`,
      ),
    ).toEqual({ ...EMPTY_FILTERS, q: "x".repeat(120) });
  });

  it("reads eligibility years sorted, once each, and only real ones", () => {
    expect(
      filtersFromSearch(
        "?elig=3&elig=1&elig=3&elig=0&elig=7&elig=-1&elig=2.5&elig=two&elig=",
      ).eligibility,
    ).toEqual([0, 1, 3]);
  });

  it("reads the announced tab and caps the page", () => {
    expect(filtersFromSearch("?status=announced&page=99999")).toEqual({
      ...EMPTY_FILTERS,
      status: "announced",
      page: 2000,
    });
    // Picks come back sorted and once each, so one set is one cached view.
    expect(
      filtersFromSearch(new URLSearchParams("pos=WR&pos=QB&pos=WR&pos="))
        .position,
    ).toEqual(["QB", "WR"]);
    expect(
      filtersFromSearch(
        `?${"ABCDEFGHIJ"
          .split("")
          .map((code) => `pos=${code}`)
          .join("&")}`,
      ).position,
    ).toHaveLength(8);
  });

  it("counts what narrows the list", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(
      activeFilterCount({ ...EMPTY_FILTERS, q: "a", gradTransfer: true }),
    ).toBe(2);
    expect(
      activeFilterCount({ ...EMPTY_FILTERS, position: ["QB", "WR"] }),
    ).toBe(1);
    expect(
      activeFilterCount({ ...EMPTY_FILTERS, sort: "oldest", page: 2 }),
    ).toBe(0);
  });
});

describe("players", () => {
  const rows = [
    wireRow({
      eventId: 4,
      recruitmentId: 1,
      lastName: "Zane",
      type: "committed",
      status: "signed",
      schoolId: "boise",
      destination: { schoolId: "boise", subdivisionId: "fbs" },
      position: "QB",
      classAtEntry: "SO",
    }),
    wireRow({
      eventId: 3,
      recruitmentId: 1,
      lastName: "Zane",
      status: "signed",
    }),
    wireRow({
      eventId: 2,
      recruitmentId: 2,
      firstName: "Marcus",
      lastName: "Hill",
      type: "withdrew",
      status: "withdrawn",
      origin: { schoolName: "Carroll College", divisionId: "naia" },
      position: "WR",
    }),
    wireRow({
      eventId: 1,
      recruitmentId: 3,
      firstName: "Adam",
      lastName: "Hill",
      isGradTransfer: true,
    }),
  ];
  it("groups moves by player, latest first", () => {
    const players = groupWirePlayers(rows);
    expect(players.map((player) => player.recruitmentId)).toEqual([1, 2, 3]);
    expect(players[0]!.moves.map((move) => move.eventId)).toEqual([4, 3]);
  });

  it("puts signed and enrolled players under Committed", () => {
    expect(statusTab("signed")).toBe("committed");
    expect(statusTab("enrolled")).toBe("committed");
    expect(statusTab("withdrawn")).toBe("withdrawn");
  });
});

describe("announced players", () => {
  it("have their own tab, on the portal only", () => {
    expect(statusTab("announced")).toBe("announced");
    expect(statusTabs("transfer").map((tab) => tab.label)).toEqual([
      "All",
      "Announced",
      "Entered",
      "Committed",
      "Withdrawn",
    ]);
    // Only a transfer can be staged: recruits have no Announced tab.
    expect(statusTabs("high_school").map((tab) => tab.value)).not.toContain(
      "announced",
    );
  });
});

describe("numbers and pages", () => {
  it("writes shares", () => {
    expect(share(3, 5)).toBe("60%");
    expect(share(9, 354)).toBe("2.5%");
    expect(share(0, 5)).toBe("0%");
    expect(share(0, 0)).toBe("0%");
  });

  it("adds a page under the last, skipping players already shown", () => {
    const all = Array.from({ length: 4 }, (_, index) =>
      wireRow({ eventId: 10 - index, recruitmentId: 10 - index }),
    );
    const first = fakeWirePage(all, "", 2);
    // A new player pushes the list down, so page 2 repeats player 9.
    all.unshift(wireRow({ eventId: 11, recruitmentId: 11, schoolId: "boise" }));
    const merged = appendWirePage(first, fakeWirePage(all, "page=2", 2));
    expect(merged.rows.map((row) => row.recruitmentId)).toEqual([10, 9, 8]);
    expect(merged).toMatchObject({ page: 2, total: 5 });
  });
});

describe("eligibility", () => {
  it("offers the years reported, and keeps a pick no one has now", () => {
    const counts = {
      years: [
        { years: 1, players: 4 },
        { years: 3, players: 2 },
      ],
      unknown: 9,
    };
    expect(eligibilityChoices(counts, [])).toEqual(counts.years);
    expect(eligibilityChoices(counts, [2, 3])).toEqual([
      { years: 1, players: 4 },
      { years: 2, players: 0 },
      { years: 3, players: 2 },
    ]);
  });

  it("gives one player's own count, past four too", () => {
    expect(yearCount(1)).toBe("1 yr");
    expect(yearsLeft(1)).toBe("1 yr left");
    expect(yearsLeft(5)).toBe("5 yrs left");
  });

  it("sums up the picks in one line", () => {
    expect(eligibilitySummary([])).toBe("All years");
    expect(eligibilitySummary([1])).toBe("1 yr");
    expect(eligibilitySummary([2])).toBe("2 yrs");
    expect(eligibilitySummary([1, 5])).toBe("1, 5 yrs");
  });
});

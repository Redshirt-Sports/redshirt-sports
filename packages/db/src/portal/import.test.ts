import { describe, expect, it } from "vitest";

import {
  csvRecordToRow,
  importRecordToRow,
  localDateToIso,
  PORTAL_IMPORT_TEMPLATE,
  parseCsv,
  parsePortalCsv,
  portalImportRowSchema,
} from "./import";

describe("parseCsv", () => {
  it("reads quoted commas, quotes and line breaks", () => {
    expect(
      parseCsv('a,b,c\r\n"Smith, Jr.","say ""hi""","two\nlines"\n'),
    ).toEqual([
      ["a", "b", "c"],
      ["Smith, Jr.", 'say "hi"', "two\nlines"],
    ]);
  });

  it("drops a byte-order mark and blank lines, keeps a last line with no newline", () => {
    expect(parseCsv("﻿a,b\n\n,\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps empty cells", () => {
    expect(parseCsv("a,,c\n,,\n1,,")).toEqual([
      ["a", "", "c"],
      ["1", "", ""],
    ]);
  });
});

describe("localDateToIso", () => {
  it("reads a bare day as local midnight, not UTC", () => {
    const iso = localDateToIso("2026-12-08");
    const local = new Date(iso);
    expect([local.getFullYear(), local.getMonth(), local.getDate()]).toEqual([
      2026, 11, 8,
    ]);
    expect(local.getHours()).toBe(0);
  });

  it("reads a typed time in local time, with a space or a T", () => {
    for (const typed of ["2026-12-08 14:30", "2026-12-08T14:30"]) {
      const local = new Date(localDateToIso(typed));
      expect([local.getDate(), local.getHours(), local.getMinutes()]).toEqual([
        8, 14, 30,
      ]);
    }
  });

  it("passes junk through for the server to reject", () => {
    expect(localDateToIso("next Tuesday")).toBe("next Tuesday");
    expect(localDateToIso(" ")).toBe("");
  });
});

describe("csvRecordToRow", () => {
  const record =
    (values: Record<string, string>) =>
    (column: string): string =>
      values[column] ?? "";
  const iso = (value: string) => `iso:${value}`;

  it("maps moves and an earlier transfer, with schools carried forward", () => {
    const row = csvRecordToRow(
      record({
        sport: " Football ",
        cycle_year: "2027",
        first_name: "Jalen",
        last_name: "Brooks",
        entered_at: "2026-12-08",
        origin_school: "Weber State",
        height: `6'2"`,
        position: "wr",
        class: "rs-jr",
        grad_transfer: "Yes",
        committed_school: "Montana",
        committed_at: "2026-12-10",
        enrolled: "yes",
        past_from_school: "Idaho State",
        past_from_start_year: "2023",
        past_entered_at: "2025-12-08",
        past_signed_at: "2025-12-20",
      }),
      iso,
    );
    expect(row).toMatchObject({
      sport: "football",
      cycleYear: 2027,
      status: "entered",
      statusGiven: false,
      enteredAt: "iso:2026-12-08",
      origin: "Weber State",
      heightIn: 74,
      position: "WR",
      classAtEntry: "RS-JR",
      isGradTransfer: true,
      newPlayer: false,
      events: [
        {
          type: "committed",
          occurredAt: "iso:2026-12-10",
          school: "Montana",
        },
        // A yes, filed at their last move: no day of its own.
        { type: "enrolled", occurredAt: "iso:2026-12-10", school: "Montana" },
      ],
      pastTransfers: [
        {
          from: "Idaho State",
          fromStartYear: 2023,
          to: null,
          enteredAt: "iso:2025-12-08",
          signedAt: "iso:2025-12-20",
        },
      ],
    });
  });

  it("fails earlier-move columns without the school they left", () => {
    // Only past_entered_at may be blank; the school never may.
    const cases: Record<string, string>[] = [
      { past_from_start_year: "2023" },
      { past_class: "so" },
      { past_entered_at: "2025-12-08" },
    ];
    for (const values of cases) {
      const row = csvRecordToRow(
        record({
          sport: "football",
          cycle_year: "2027",
          first_name: "Jalen",
          last_name: "Brooks",
          entered_at: "2026-12-08",
          origin_school: "Montana",
          ...values,
        }),
        () => "2026-12-08T07:00:00.000Z",
      );
      const result = portalImportRowSchema.safeParse(row);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual([
        "pastTransfers",
        0,
        "from",
      ]);
    }
  });

  it("chains several earlier schools, each leading to the one after it", () => {
    const { pastTransfers } = csvRecordToRow(
      record({
        origin_school: "Syracuse",
        past_from_school: "Toledo",
        past_2_from_school: "Wisconsin",
        past_2_from_school_id: "wis-1",
        past_3_from_school: "Iowa",
        past_4_from_school: "Ohio",
        past_4_to_school: "Elsewhere",
      }),
      iso,
    );
    expect(pastTransfers.map(({ from, to }) => [from, to])).toEqual([
      ["Toledo", null],
      [{ schoolId: "wis-1" }, "Toledo"],
      ["Iowa", { schoolId: "wis-1" }],
      ["Ohio", "Elsewhere"],
    ]);
  });

  it("prefers a school id, and leaves bad numbers for the server", () => {
    const row = csvRecordToRow(
      record({
        origin_school: "MSU",
        origin_school_id: "abc-123",
        cycle_year: "twenty",
        height: "74",
      }),
      iso,
    );
    expect(row.origin).toEqual({ schoolId: "abc-123" });
    expect(row.cycleYear).toBe("twenty");
    expect(row.heightIn).toBe(74);
    expect(row.pastTransfers).toEqual([]);
    expect(row.events).toEqual([]);
  });

  it("takes committed and signed schools by id, signed defaulting to committed", () => {
    const moves = (values: Record<string, string>) =>
      csvRecordToRow(
        record({
          committed_school: "MSU",
          committed_school_id: "abc-123",
          committed_at: "2026-12-10",
          signed_at: "2026-12-18",
          enrolled: "yes",
          ...values,
        }),
        iso,
      ).events.map((event) => event.school);

    const committed = { schoolId: "abc-123" };
    expect(moves({})).toEqual([committed, committed, committed]);
    const signed = { schoolId: "def-456" };
    expect(moves({ signed_school_id: "def-456" })).toEqual([
      committed,
      signed,
      signed,
    ]);
  });

  it("takes an earlier move's schools by id, with or without their names", () => {
    const row = csvRecordToRow(
      record({
        past_from_school: "MSU",
        past_from_school_id: "abc-123",
        past_to_school_id: "def-456",
      }),
      iso,
    );
    expect(row.pastTransfers).toMatchObject([
      { from: { schoolId: "abc-123" }, to: { schoolId: "def-456" } },
    ]);
  });
});

describe("parsePortalCsv", () => {
  it("matches columns in any order and case, and names unknown and missing ones", () => {
    const parsed = parsePortalCsv(
      "Last Name,FIRST_NAME,sport,Cycle_Year,entered_at,origin_school,nickname\nBrooks,Jalen,football,2027,2026-12-08,Montana,JB",
    );
    expect(parsed.missingColumns).toEqual([]);
    expect(parsed.unknownColumns).toEqual(["nickname"]);
    expect(importRecordToRow(parsed.records[0]!)).toMatchObject({
      firstName: "Jalen",
      lastName: "Brooks",
      origin: "Montana",
    });
    expect(parsePortalCsv("first_name\nJalen").missingColumns).toEqual([
      "sport",
      "cycle_year",
      "last_name",
      "entered_at",
      "origin_school",
    ]);
  });

  it("reads its own template into a row the server accepts", () => {
    const [header, example] = parseCsv(PORTAL_IMPORT_TEMPLATE);
    expect(example).toHaveLength(header!.length);
    const parsed = parsePortalCsv(PORTAL_IMPORT_TEMPLATE);
    expect(parsed.unknownColumns).toEqual([]);
    const row = portalImportRowSchema.parse(
      importRecordToRow(parsed.records[0]!),
    );
    expect(row).toMatchObject({
      status: "announced",
      statusGiven: true,
      heightIn: 72,
      origin: "Weber State",
      originStartYear: 2026,
      sourceType: "social",
      pastTransfers: [
        { from: "Idaho State", classAtEntry: "SO", to: null },
        { from: "Montana State", to: "Idaho State", fromStartYear: 2023 },
      ],
    });
  });
});

describe("portalImportRowSchema", () => {
  const base = {
    sport: "football",
    cycleYear: 2027,
    firstName: "Jalen",
    lastName: "Brooks",
    enteredAt: "2026-12-08T07:00:00.000Z",
    origin: "Montana",
  };

  it("names the field that's wrong", () => {
    const result = portalImportRowSchema.safeParse({
      ...base,
      enteredAt: "next Tuesday",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["enteredAt"]);
  });

  it("takes an earlier school without the day they entered the portal", () => {
    const row = portalImportRowSchema.parse({
      ...base,
      pastTransfers: [{ from: "Idaho State", fromStartYear: 2023 }],
    });
    expect(row.pastTransfers[0]?.enteredAt).toBeUndefined();
  });

  it("refuses player_id with new_player", () => {
    expect(
      portalImportRowSchema.safeParse({ ...base, playerId: 4, newPlayer: true })
        .success,
    ).toBe(false);
  });
});

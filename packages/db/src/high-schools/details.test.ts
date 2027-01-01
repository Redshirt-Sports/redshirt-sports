import { describe, expect, it } from "vitest";

import { fillDetails, readHighSchoolDetails } from "./details";

const read = (row: Record<string, string>) =>
  readHighSchoolDetails((column) => row[column] ?? "");

describe("readHighSchoolDetails", () => {
  it("reads what a list has and leaves the rest empty", () => {
    expect(
      read({ mascot: " Yellow  Jackets ", primary_color: "#56333c" }),
    ).toEqual({
      mascot: "Yellow Jackets",
      primaryColor: "#56333C",
      secondaryColor: null,
      address: null,
      zipCode: null,
      website: null,
      socials: null,
      abbreviation: null,
      knownAs: null,
      stateAssociation: null,
    });
  });

  it.each([
    ["36310", "36310"],
    ["2116", "02116"],
    ["2116-1234", "02116-1234"],
    ["36310-", "36310"],
    ["999999", null],
  ])("reads ZIP code %s as %s", (zip_code, expected) => {
    expect(read({ zip_code }).zipCode).toBe(expected);
  });

  it.each([
    ["https://a.org/?fbclid=abc", "https://a.org/"],
    ["https://a.org/?page=2&utm_source=x", "https://a.org/?page=2"],
    ["www.eacougar.com", "http://www.eacougar.com/"],
    ["hhttps://a.org", "https://a.org/"],
    ["javascript:alert(1)", null],
    ["not a site", null],
    ["none", null],
  ])("reads website %s as %s", (website, expected) => {
    expect(read({ website }).website).toBe(expected);
  });

  it("turns handles and profile links into links", () => {
    expect(
      read({
        socials: JSON.stringify({
          footballTwitter: "@ACAFootball",
          athleticsInstagram: "aca.generals",
          basketballTwitter: "not a handle",
          twitter: "https://twitter.com/aca?lang=en",
          facebook: "http://www.facebook.com/profile.php?id=12&ref=hl",
          instagram: "https://evil.example/aca",
          youtube: "https://www.youtube.com/channel/ucmzghhkks",
          other: "https://x.com/aca",
        }),
      }).socials,
    ).toEqual({
      footballTwitter: "https://x.com/ACAFootball",
      athleticsInstagram: "https://www.instagram.com/aca.generals",
      twitter: "https://twitter.com/aca",
      facebook: "https://www.facebook.com/profile.php?id=12",
    });
    expect(read({ socials: "{oops" }).socials).toBeNull();
    expect(read({ socials: "null" }).socials).toBeNull();
  });

  it("drops a mascot or abbreviation that's something else", () => {
    expect(
      read({
        mascot: "Emerald Ridge Jaguars Puyallup, WA",
        abbreviation: "Booker T. Washington",
      }),
    ).toMatchObject({ mascot: null, abbreviation: null });
  });
});

describe("fillDetails", () => {
  it("fills only what's missing", () => {
    const kept = read({ mascot: "Saints" });
    const other = read({
      mascot: "Lions",
      website: "https://a.org",
    });
    expect(fillDetails(kept, other)).toMatchObject({
      mascot: "Saints",
      website: "https://a.org/",
    });
  });
});

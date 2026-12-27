import { archiveFilterHref } from "@/features/articles/archive-filter-href";

const base = {
  path: "/college/football/news",
  current: "",
  storyType: "",
  sort: "newest",
  query: "",
};

describe("archiveFilterHref", () => {
  it("is the bare path with nothing picked", () => {
    expect(archiveFilterHref(base)).toBe("/college/football/news");
  });

  it("carries every filter into the chosen section, from page 1", () => {
    expect(
      archiveFilterHref({
        path: "/college/football/news/fcs",
        current: "page=4&sort=newest&ref=nav",
        storyType: "analysis",
        sort: "oldest",
        query: " montana ",
      }),
    ).toBe(
      "/college/football/news/fcs?sort=oldest&ref=nav&type=analysis&q=montana",
    );
  });
});

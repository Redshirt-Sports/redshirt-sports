import {
  createArticleSlugCache,
  FOUND_TTL_MS,
  MISSING_TTL_MS,
  SLUG_MAX_ENTRIES,
} from "@/features/articles/article-slug-cache";

describe("createArticleSlugCache", () => {
  it("remembers a found slug for five minutes", async () => {
    let time = 0;
    const load = vi.fn().mockResolvedValue(true);
    const exists = createArticleSlugCache(load, () => time);
    expect(await exists("a")).toBe(true);
    time = FOUND_TTL_MS - 1;
    await exists("a");
    expect(load).toHaveBeenCalledTimes(1);
    time = FOUND_TTL_MS;
    await exists("a");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("forgets a missing slug after a minute, so a new article shows up", async () => {
    let time = 0;
    const load = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const exists = createArticleSlugCache(load, () => time);
    expect(await exists("new")).toBe(false);
    time = MISSING_TTL_MS - 1;
    expect(await exists("new")).toBe(false);
    time = MISSING_TTL_MS;
    expect(await exists("new")).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("drops the oldest entry past the cap", async () => {
    const load = vi.fn().mockResolvedValue(false);
    const exists = createArticleSlugCache(load, () => 0);
    for (let i = 0; i <= SLUG_MAX_ENTRIES; i++) await exists(`s${i}`);
    load.mockClear();
    await exists(`s${SLUG_MAX_ENTRIES}`);
    expect(load).not.toHaveBeenCalled();
    await exists("s0");
    expect(load).toHaveBeenCalledWith("s0");
  });

  it("uses the clock by default", async () => {
    const load = vi.fn().mockResolvedValue(true);
    const exists = createArticleSlugCache(load);
    await exists("a");
    await exists("a");
    expect(load).toHaveBeenCalledTimes(1);
  });
});

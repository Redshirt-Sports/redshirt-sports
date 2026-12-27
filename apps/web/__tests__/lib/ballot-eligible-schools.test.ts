const { mockFetch } = vi.hoisted(() => ({ mockFetch: vi.fn() }));

vi.mock("@redshirt-sports/sanity/live", () => ({
  cachedSanityRemote: async (options: unknown) => ({
    data: await mockFetch(options),
  }),
}));

import { getBallotEligibleSanityIds } from "@/features/voting/ballot-eligible-schools";

describe("getBallotEligibleSanityIds", () => {
  beforeEach(() => mockFetch.mockReset());

  it("returns the poll's school ids as a set", async () => {
    mockFetch.mockResolvedValue(["school-a", "school-b"]);
    const ids = await getBallotEligibleSanityIds("football", "fcs");
    expect([...ids]).toEqual(["school-a", "school-b"]);
    expect(mockFetch).toHaveBeenCalledWith({
      query: expect.any(String),
      params: { sport: "football", subgrouping: "fcs" },
    });
  });

  it("treats a missing result as no eligible schools", async () => {
    mockFetch.mockResolvedValue(null);
    expect((await getBallotEligibleSanityIds("football", "fcs")).size).toBe(0);
  });
});

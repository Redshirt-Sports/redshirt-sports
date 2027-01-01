import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { preview, save } = vi.hoisted(() => ({
  preview: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/features/high-schools/high-schools-actions", () => ({
  previewHighSchoolImport: preview,
  importHighSchools: save,
}));

import { accessibilityIssues } from "@/__tests__/helpers/axe";
import { HighSchoolImport } from "@/features/high-schools/components/high-school-import";

const found = {
  ok: true,
  added: 28759,
  filled: 899,
  matched: 899,
  notInFile: 138,
  heldCount: 1,
  held: [
    {
      listed: { id: 2, name: "Central", city: "Houston", state: "TX" },
      reason: "other_town",
      candidates: [{ name: "Central", city: "Dallas", state: "TX" }],
      more: 2,
    },
  ],
  skippedCount: 1,
  skipped: [
    { name: "Hill Middle", city: "Dallas", state: "TX", reason: "repeated" },
  ],
};

async function check() {
  const user = userEvent.setup();
  render(<HighSchoolImport base="/recruiting" />);
  expect(screen.getByRole("button", { name: "Preview" })).toBeDisabled();
  await user.upload(
    screen.getByLabelText("CSV file"),
    new File(["name,city,state"], "schools.csv", { type: "text/csv" }),
  );
  await user.click(screen.getByRole("button", { name: "Preview" }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  preview.mockResolvedValue(found);
});

describe("HighSchoolImport", () => {
  it("previews, then imports the same file", async () => {
    save.mockResolvedValue({ ok: true, message: "Added 28,759 schools." });
    const user = await check();
    expect(await screen.findByText("28,759")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nothing is saved yet",
    );
    expect(screen.getByRole("link", { name: /^Central/ })).toHaveAttribute(
      "href",
      "/recruiting/high-schools?q=Central",
    );
    expect(screen.getByText("and 2 more")).toBeVisible();
    expect(await accessibilityIssues(document.body)).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(await screen.findByText("Added 28,759 schools.")).toBeVisible();
    expect(save.mock.calls[0]![0].get("file").size).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
  });

  it("won't import when there's nothing to do", async () => {
    preview.mockResolvedValue({ ...found, added: 0, filled: 0 });
    await check();
    expect(
      await screen.findByRole("button", { name: "Import" }),
    ).toBeDisabled();
  });

  it("says why a file was refused or a call was lost", async () => {
    preview.mockResolvedValueOnce({ ok: false, message: "No state column." });
    const user = await check();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No state column.",
    );
    preview.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByText(/didn't come back/)).toBeVisible();
    expect(await accessibilityIssues(document.body)).toEqual([]);
  });
});

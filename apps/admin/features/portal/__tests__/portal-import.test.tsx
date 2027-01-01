import type {
  importRecordToRow,
  PortalImportResult,
} from "@redshirt-sports/db/portal";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { preview, apply, update, mockToast } = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(),
  update: vi.fn(),
  mockToast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/features/high-schools/high-schools-actions", () => ({
  findHighSchools: vi.fn(async () => []),
}));
vi.mock("@/features/portal/portal-actions", () => ({
  applyPortalImport: apply,
  previewPortalImport: preview,
  updatePortalImport: update,
  findPortalSchools: vi.fn(async () => []),
}));
vi.mock("@redshirt-sports/ui/components/toast", () => ({ toast: mockToast }));

import { PortalImport } from "@/features/portal/components/portal-import";

type Row = ReturnType<typeof importRecordToRow>;

const CSV = [
  "sport,cycle_year,first_name,last_name,entered_at,origin_school,position,past_from_school,past_2_from_school",
  "football,2027,Jalen,Brooks,2026-12-08,Syracuse,WR,Toledo,Wisconsin",
  "football,2027,Marcus,Sample,2026-12-08,Nowhere,QB,,",
].join("\n");

const respond =
  (outcome: PortalImportResult["outcome"], withId: boolean) =>
  async ({ rows, firstLine }: { rows: Row[]; firstLine: number }) =>
    rows.map(
      (row, i): PortalImportResult => ({
        line: firstLine + i,
        name: `${row.firstName} ${row.lastName}`,
        outcome: row.origin === "Nowhere" ? "skipped" : outcome,
        note: row.origin === "Nowhere" ? "Origin school: not listed" : "ok",
        ...(withId && row.origin !== "Nowhere"
          ? { playerId: 100 + firstLine + i }
          : {}),
        past: row.pastTransfers.map(() => ({
          outcome: "recorded" as const,
          note: "added",
        })),
      }),
    );

const chooseFile = (user: ReturnType<typeof userEvent.setup>) =>
  user.upload(
    screen.getByLabelText("CSV file"),
    new File([CSV], "portal.csv", { type: "text/csv" }),
  );

async function previewed() {
  const user = userEvent.setup();
  await chooseFile(user);
  await user.click(await screen.findByRole("button", { name: "Preview" }));
  await screen.findByRole("heading", { name: "Preview" });
  return user;
}

const retype = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  value: string,
) => {
  const input = within(screen.getByRole("dialog")).getByLabelText(label);
  await user.clear(input);
  await user.type(input, value);
};

describe("PortalImport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    preview.mockImplementation(respond("created", false));
    apply.mockImplementation(respond("created", true));
  });

  it("edits a row in the preview, rechecks only that row, and imports the edit", async () => {
    render(<PortalImport />);
    const user = await previewed();
    await user.click(
      screen.getByRole("button", { name: "Edit row 1, Jalen Brooks" }),
    );
    await retype(user, "Last name", "Brookes");
    await user.click(screen.getByRole("button", { name: "Save and check" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    const recheck = preview.mock.lastCall![0];
    expect(recheck).toMatchObject({ firstLine: 1 });
    expect(recheck.rows).toHaveLength(1);
    expect(screen.getByText("Jalen Brookes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Import 2 rows" }));
    await screen.findByRole("heading", { name: "Imported" });
    const [{ rows }] = apply.mock.lastCall!;
    expect(rows.map((row: Row) => row.lastName)).toEqual(["Brookes", "Sample"]);
    expect(rows[0].pastTransfers).toMatchObject([
      { from: "Toledo", to: null },
      { from: "Wisconsin", to: "Toledo" },
    ]);
  });

  it("keeps the dialog open with the reason while a row still won't import", async () => {
    render(<PortalImport />);
    const user = await previewed();
    await user.click(
      screen.getByRole("button", { name: "Edit row 2, Marcus Sample" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("not listed");
    await user.click(screen.getByRole("button", { name: "Save and check" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("not listed"),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("saves an edit to an imported player against the row as last saved", async () => {
    render(<PortalImport />);
    const user = await previewed();
    await user.click(screen.getByRole("button", { name: "Import 2 rows" }));
    await screen.findByRole("heading", { name: "Imported" });

    const edit = async (suffix: string) => {
      await user.click(
        screen.getByRole("button", { name: "Edit row 1, Jalen Brooks" }),
      );
      await retype(user, "Suffix", suffix);
      await user.click(screen.getByRole("button", { name: "Save changes" }));
    };
    const result = { line: 1, name: "Jalen Brooks", playerId: 101, past: [] };

    update.mockResolvedValueOnce({ ...result, outcome: "failed", note: "No" });
    await edit("Jr.");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("No"),
    );
    update.mockResolvedValue({ ...result, outcome: "updated", note: "Saved" });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await edit("III");
    await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
    expect(
      update.mock.calls.map(([call]) => [
        call.playerId,
        call.before.suffix,
        call.after.suffix,
      ]),
    ).toEqual([
      [101, null, "Jr."],
      [101, null, "Jr."],
      [101, "Jr.", "III"],
    ]);
  });

  it("imports a skipped row once it's fixed", async () => {
    render(<PortalImport />);
    const user = await previewed();
    await user.click(screen.getByRole("button", { name: "Import 2 rows" }));
    await screen.findByRole("heading", { name: "Imported" });
    await user.click(
      screen.getByRole("button", { name: "Edit row 2, Marcus Sample" }),
    );
    await user.click(screen.getByRole("button", { name: "Save and check" }));
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    expect(apply.mock.lastCall![0]).toMatchObject({ firstLine: 2 });
    expect(update).not.toHaveBeenCalled();
  });

  it("starts over after the page is left and shown again", async () => {
    // What Next does with a page you navigate away from.
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PortalImport />
      </Activity>
    );
    const { rerender } = render(page("visible"));
    await previewed();
    await act(async () => rerender(page("hidden")));
    await act(async () => rerender(page("visible")));
    expect(screen.queryByText("portal.csv")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Preview" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText<HTMLInputElement>("CSV file").files,
    ).toHaveLength(0);
  });
});

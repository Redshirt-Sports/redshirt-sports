import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  preview: vi.fn(),
  apply: vi.fn(),
  getToken: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/actions/portal", () => ({
  previewPortalImport: mocks.preview,
  applyPortalImport: mocks.apply,
}));
vi.mock("@redshirt-sports/auth/client", () => ({
  useAuth: () => ({ getToken: mocks.getToken }),
}));
vi.mock("@redshirt-sports/ui/components/toast", () => ({
  toast: { success: vi.fn(), error: mocks.error },
}));

import { PortalImport } from "@/components/portal/portal-import";

const result = {
  line: 1,
  name: "Jalen Brooks",
  outcome: "created",
  note: "New player",
  past: [],
};

async function preview() {
  const user = userEvent.setup();
  render(<PortalImport />);
  await user.upload(
    screen.getByLabelText("CSV file"),
    new File(
      [
        "sport,cycle_year,first_name,last_name,entered_at,origin_school\nfootball,2027,Jalen,Brooks,2026-12-08,Montana",
      ],
      "portal.csv",
      { type: "text/csv" },
    ),
  );
  await user.click(screen.getByRole("button", { name: "Preview" }));
}

beforeEach(() => vi.clearAllMocks());

describe("PortalImport when the session lapses", () => {
  it("refreshes the token and resends the batch", async () => {
    mocks.preview.mockResolvedValueOnce(null).mockResolvedValue([result]);
    await preview();

    await waitFor(() => expect(screen.getByText("Jalen Brooks")).toBeTruthy());
    expect(mocks.getToken).toHaveBeenCalledWith({ skipCache: true });
    expect(mocks.preview).toHaveBeenCalledTimes(2);
    expect(mocks.preview.mock.calls[1]).toEqual(mocks.preview.mock.calls[0]);
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("stops and says so when the refresh doesn't help", async () => {
    mocks.preview.mockResolvedValue(null);
    await preview();

    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith(
        expect.stringContaining("signed out"),
      ),
    );
    expect(mocks.preview).toHaveBeenCalledTimes(2);
  });
});

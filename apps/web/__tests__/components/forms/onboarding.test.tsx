import { toast } from "@redshirt-sports/ui/components/toast";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Onboarding from "@/features/voting/components/onboarding";

const { mockPush, mockReload, mockCompleteOnboarding, mockSearchParams } =
  vi.hoisted(() => ({
    mockPush: vi.fn(),
    mockReload: vi.fn(),
    mockCompleteOnboarding: vi.fn(),
    mockSearchParams: vi.fn(
      () => new URLSearchParams("redirect_url=/dashboard"),
    ),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => mockSearchParams(),
}));

vi.mock("@redshirt-sports/auth/client", () => ({
  useUser: () => ({
    user: { reload: mockReload },
  }),
}));

vi.mock("@/features/onboarding/onboarding-actions", () => ({
  completeOnboarding: mockCompleteOnboarding,
}));

vi.mock("@redshirt-sports/ui/components/toast", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe("Onboarding", () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockReload.mockReset();
    mockCompleteOnboarding.mockReset();
  });

  it("submits organization details successfully", async () => {
    mockCompleteOnboarding.mockResolvedValue({ message: "ok" });
    const user = userEvent.setup();
    render(<Onboarding />);

    await user.type(
      screen.getByPlaceholderText("Enter your organization's name"),
      "Redshirt Sports",
    );
    await user.type(
      screen.getByPlaceholderText("Enter your job title or role"),
      "Editor",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(mockCompleteOnboarding).toHaveBeenCalled();
      expect(mockReload).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith(
        "Onboarding completed successfully!",
      );
      expect(mockPush).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("shows an error toast when onboarding fails", async () => {
    mockCompleteOnboarding.mockResolvedValue({ error: "Something went wrong" });
    const user = userEvent.setup();
    render(<Onboarding />);

    await user.type(
      screen.getByPlaceholderText("Enter your organization's name"),
      "RS",
    );
    await user.type(
      screen.getByPlaceholderText("Enter your job title or role"),
      "Writer",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Something went wrong");
    });
  });

  it("ignores an off-site redirect_url", async () => {
    mockSearchParams.mockReturnValue(
      new URLSearchParams("redirect_url=https://evil.example/phish"),
    );
    mockCompleteOnboarding.mockResolvedValue({ message: "ok" });
    const user = userEvent.setup();
    render(<Onboarding />);

    await user.type(
      screen.getByPlaceholderText("Enter your organization's name"),
      "Redshirt Sports",
    );
    await user.type(
      screen.getByPlaceholderText("Enter your job title or role"),
      "Editor",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalled();
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("skips redirect when no redirect_url search param is present", async () => {
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockCompleteOnboarding.mockResolvedValue({ message: "ok" });
    const user = userEvent.setup();
    render(<Onboarding />);

    await user.type(
      screen.getByPlaceholderText("Enter your organization's name"),
      "Redshirt Sports",
    );
    await user.type(
      screen.getByPlaceholderText("Enter your job title or role"),
      "Editor",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(mockPush).not.toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalled();
    });
  });

  it("shows what's missing instead of submitting", async () => {
    const user = userEvent.setup();
    render(<Onboarding />);
    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(
      await screen.findByText(
        "Organization Name must be at least 2 characters",
      ),
    ).toBeInTheDocument();
    expect(mockCompleteOnboarding).not.toHaveBeenCalled();
  });

  it("can't be sent twice while it's sending", async () => {
    let finish = (_: unknown) => {};
    mockCompleteOnboarding.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    render(<Onboarding />);
    await user.type(
      screen.getByPlaceholderText("Enter your organization's name"),
      "Redshirt Sports",
    );
    await user.type(
      screen.getByPlaceholderText("Enter your job title or role"),
      "Editor",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(
      await screen.findByRole("button", { name: "Submitting…" }),
    ).toBeDisabled();
    finish({ error: "No" });
    expect(await screen.findByRole("button", { name: "Submit" })).toBeEnabled();
  });
});

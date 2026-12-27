import { render } from "@testing-library/react";

const { mockRefresh, mockVisualEditing } = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockVisualEditing: vi.fn((_props: Record<string, unknown>) => null),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));
vi.mock("next-sanity/visual-editing/client-component", () => ({
  VisualEditing: mockVisualEditing,
}));

import { DraftVisualEditing } from "@/components/draft-visual-editing";

describe("DraftVisualEditing", () => {
  afterEach(() => vi.useRealTimers());

  it("refreshes the page when Studio reports an edit", async () => {
    vi.useFakeTimers();
    const onPerspectiveChange = vi.fn();
    render(<DraftVisualEditing onPerspectiveChange={onPerspectiveChange} />);

    const props = mockVisualEditing.mock.calls[0]?.[0] as {
      onPerspectiveChange: unknown;
      refresh: (payload: { source: string }) => Promise<void>;
    };
    expect(props.onPerspectiveChange).toBe(onPerspectiveChange);

    const done = props.refresh({ source: "mutation" });
    expect(mockRefresh).toHaveBeenCalledOnce();
    await vi.runAllTimersAsync();
    await expect(done).resolves.toBeUndefined();
  });
});

import { act, fireEvent, render, screen } from "@testing-library/react";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { createContext, Suspense, startTransition, use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeskFilters } from "@/components/desk-filters";

// The real nuqs adapter over a fake Next router. Like the app router, writing
// history updates useSearchParams at once, and replace() keeps the caller's
// transition pending until the server answers.
const router = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
}));
const SearchContext = createContext("");

vi.mock("next/navigation.js", () => ({
  useRouter: () => router,
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(use(SearchContext)),
}));

let answers: Array<() => void> = [];
let setSearch: (search: string) => void;
let setResults: (results: Promise<void> | null) => void;

function Results({ results }: { results: Promise<void> | null }) {
  if (results) use(results);
  return null;
}

function Harness() {
  const [search, updateSearch] = useState(window.location.search);
  const [results, updateResults] = useState<Promise<void> | null>(null);
  setSearch = updateSearch;
  setResults = updateResults;
  return (
    <SearchContext value={search}>
      <NuqsAdapter>
        <Suspense>
          <DeskFilters searchPlaceholder="Search" selects={[]} />
          <Results results={results} />
        </Suspense>
      </NuqsAdapter>
    </SearchContext>
  );
}

const box = () => screen.getByRole<HTMLInputElement>("searchbox");
const type = (value: string) =>
  act(async () => {
    fireEvent.change(box(), { target: { value } });
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
// The 300ms debounce, plus up to 150ms nuqs leaves between URL writes.
const pause = () => wait(600);
const loading = () => screen.queryByLabelText("Loading") !== null;
const serverAnswers = () =>
  act(async () => {
    for (const answer of answers.splice(0)) answer();
  });
const searched = () =>
  router.replace.mock.calls.map(([href]) => new URL(href).search);

const replaceState = window.history.replaceState.bind(window.history);

beforeEach(() => {
  // Leave performance.now real: nuqs times its URL writes with it across tests.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  answers = [];
  replaceState(null, "", "/portal");
  window.history.replaceState = (state, unused, url) => {
    replaceState(state, unused, url);
    setSearch?.(window.location.search);
  };
  router.replace.mockReset().mockImplementation(() => {
    setResults(new Promise(() => {}));
    answers.push(() => startTransition(() => setResults(null)));
  });
});

afterEach(async () => {
  // nuqs queues are module-wide; a history pop is how the adapter clears them.
  await act(async () => {
    window.dispatchEvent(new PopStateEvent("popstate"));
    await vi.runAllTimersAsync();
  });
  vi.useRealTimers();
});

describe("DeskFilters search", () => {
  it("searches once, after a pause in typing", async () => {
    render(<Harness />);
    for (const value of ["j", "jo", "joh", "john"]) {
      await type(value);
      await wait(100);
    }
    expect(searched()).toEqual([]);

    await pause();
    expect(searched()).toEqual(["?q=john"]);
  });

  it("keeps what was typed while the last search was loading", async () => {
    render(<Harness />);
    await type("joh");
    await pause();
    expect(loading()).toBe(true);

    await type("johnson");
    await serverAnswers();
    expect(box().value).toBe("johnson");

    await pause();
    await serverAnswers();
    expect(box().value).toBe("johnson");
    expect(searched()).toEqual(["?q=joh", "?q=johnson"]);
    expect(loading()).toBe(false);
  });

  it("keeps a trailing space between two names", async () => {
    render(<Harness />);
    await type("john ");
    await pause();
    await serverAnswers();

    expect(box().value).toBe("john ");
  });

  it("goes back to everyone without the pause when the box is emptied", async () => {
    render(<Harness />);
    await type("jo");
    await pause();
    await type("");
    // Past the gap between writes, short of the debounce.
    await wait(200);
    await serverAnswers();

    expect(box().value).toBe("");
    expect(searched().at(-1)).toBe("");
  });

  it("starts from the URL's search and drops the page on a new one", async () => {
    replaceState(null, "", "/portal?q=smith&page=3");
    render(<Harness />);
    expect(box().value).toBe("smith");

    await type("smiths");
    await pause();
    expect(searched()).toEqual(["?q=smiths"]);
  });

  it("cancels a search still waiting when cleared", async () => {
    replaceState(null, "", "/portal?q=smith");
    render(<Harness />);
    await type("smiths");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    });
    await pause();

    expect(box().value).toBe("");
    expect(searched()).toEqual([""]);
  });
});

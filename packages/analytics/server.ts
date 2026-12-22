import "server-only";
import { after } from "next/server";
import { PostHog } from "posthog-node";

import { keys } from "./keys";

const { NEXT_PUBLIC_POSTHOG_KEY, NEXT_PUBLIC_POSTHOG_HOST } = keys();

export const analytics =
  NEXT_PUBLIC_POSTHOG_KEY && NEXT_PUBLIC_POSTHOG_HOST
    ? new PostHog(NEXT_PUBLIC_POSTHOG_KEY, {
        host: NEXT_PUBLIC_POSTHOG_HOST,

        // Don't batch events and flush immediately - we're running in a serverless environment
        flushAt: 1,
        flushInterval: 0,

        // Without this the function can freeze as soon as it responds, with
        // the event still unsent.
        waitUntil: (promise) => {
          try {
            after(() => promise);
          } catch {
            // Not in a request (a build, or a cached render): nothing to hold.
          }
        },

        // Flags gate page renders; fall back fast rather than hold the page.
        featureFlagsRequestTimeoutMs: 1500,
      })
    : undefined;

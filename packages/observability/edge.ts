/*
 * This file configures the initialization of Sentry for edge runtime.
 * The config you add here will be used whenever a page or API route is loaded in an edge runtime.
 * https://docs.sentry.io/platforms/javascript/guides/nextjs/
 */

import * as Sentry from "@sentry/nextjs";

import { dataCollection } from "./data-collection";
import {
  ignoredServerSpans,
  serverBeforeSend,
  serverIgnoreErrors,
} from "./filters";
import { keys } from "./keys";

export const initializeSentry = (): ReturnType<typeof Sentry.init> =>
  Sentry.init({
    dsn: keys().NEXT_PUBLIC_SENTRY_DSN,
    release: process.env.VERCEL_GIT_COMMIT_SHA,

    dataCollection,

    // Errors are always sent; this is only the share of requests traced.
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1,

    // Setting this option to true will print useful information to the console while you're setting up Sentry.
    debug: false,

    ignoreErrors: serverIgnoreErrors,
    ignoreSpans: ignoredServerSpans,
    beforeSend: serverBeforeSend,

    // Integrations for console logging
    integrations: [
      // Send console.log, console.error, and console.warn calls as logs to Sentry
      Sentry.consoleLoggingIntegration({ levels: ["log", "error", "warn"] }),
    ],
  });

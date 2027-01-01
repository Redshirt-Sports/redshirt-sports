import "server-only";

import { auth, currentUser } from "@redshirt-sports/auth/server";
import { FantasyError } from "@redshirt-sports/db/fantasy";
import { createUser, getUserDisplayFields } from "@redshirt-sports/db/queries";
import * as Sentry from "@sentry/nextjs";

import type { FantasyFormState } from "@/features/fantasy/fantasy-format";

/** Shared by the fantasy server actions; not an action file itself. */

const SERVER_ERROR: FantasyFormState = {
  status: "error",
  message: "Something went wrong. Try again in a minute.",
};

export function text(formData: FormData, name: string, max = 200) {
  const value = formData.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}

/** Every string value of a repeated field, such as a group of checkboxes. */
export function texts(formData: FormData, name: string, max = 64) {
  return formData
    .getAll(name)
    .flatMap((value) =>
      typeof value === "string" ? [value.slice(0, max)] : [],
    );
}

export async function signedInUser() {
  const { userId } = await auth.protect();
  // League rows point at users. The Clerk webhook normally adds the row; if
  // it hasn't landed yet, add it here so the first league still works.
  if (!(await getUserDisplayFields(userId))) {
    const user = await currentUser();
    await createUser({
      id: userId,
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
    });
  }
  return userId;
}

/** A rule the user broke becomes a message; anything else goes to Sentry. */
export function failure(error: unknown): FantasyFormState {
  if (error instanceof FantasyError) {
    return { status: "error", message: error.message };
  }
  Sentry.captureException(error);
  return SERVER_ERROR;
}

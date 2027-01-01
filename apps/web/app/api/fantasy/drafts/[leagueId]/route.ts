import { auth } from "@redshirt-sports/auth/server";
import { pollDraft } from "@redshirt-sports/db/fantasy";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Draft rooms poll this every few seconds. It runs the pick clock (making any
 * pick that's past due) and returns only where the draft stands.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ leagueId: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { leagueId } = await params;
  const clock = UUID.test(leagueId)
    ? await pollDraft({ leagueId, now: new Date() })
    : null;
  if (!clock) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(
    { status: clock.status, currentPick: clock.currentPick },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

import { getOptionalServerUid } from "@/lib/auth/session-server";
import { recordVote } from "@/lib/friendPollServer";
import { friendVoteSchema } from "@/lib/validation";

export const maxDuration = 60;

export async function POST(request: Request) {
  const input = friendVoteSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Invalid vote" }, { status: 400 });
  const result = await recordVote(input.data, await getOptionalServerUid());
  return Response.json({ result });
}

import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";
import { friendVoteSchema, portraitsSchema } from "@/lib/validation";
import type { PurposePortrait } from "@/types";

const polls = () => adminDb.collection("_friendPolls");
const byToken = (token: string) => polls().where("token", "==", token).limit(1);

/** Never pass the document, owner ID, counts or voter markers to a visitor. */
export async function getBallot(token: string): Promise<PurposePortrait[] | null> {
  if (!z.uuidv4().safeParse(token).success) return null;
  const [poll] = (await byToken(token).select("portraits").get()).docs;
  return poll ? portraitsSchema.parse(poll.get("portraits")) : null;
}

export async function recordVote(input: z.infer<typeof friendVoteSchema>, viewer: string | null) {
  const { token, choice, voter } = input;
  const marker = createHash("sha256").update(`${token}:${voter}`).digest("hex");
  return adminDb.runTransaction(async (transaction) => {
    const [poll] = (await transaction.get(byToken(token))).docs;
    if (!poll) return "closed";
    if (poll.id === viewer) return "owner";
    const voters: string[] = poll.get("voters");
    if (voters.includes(marker)) return "already";
    // Bound anonymous writes and document size. A browser marker isn't proof of identity.
    if (voters.length >= 100) return "full";
    const counts: number[] = poll.get("counts");
    counts[choice] += 1;
    transaction.update(poll.ref, { counts, voters: [...voters, marker] });
    return "recorded";
  });
}

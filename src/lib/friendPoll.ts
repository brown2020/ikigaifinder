"use server";

import type { z } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";
import { requireAuth } from "@/lib/auth/session-server";
import { pollCommandSchema } from "@/lib/validation";
import type { FriendPoll } from "@/types";

/** One active snapshot per account. New answers never silently change an existing invitation. */
export async function manageFriendPoll(
  expectedUid: string,
  input: z.infer<typeof pollCommandSchema>
): Promise<FriendPoll | null> {
  const { uid } = await requireAuth();
  if (uid !== expectedUid) throw new Error("Account changed");
  const command = pollCommandSchema.parse(input);
  const ref = adminDb.collection("_friendPolls").doc(uid);
  return adminDb.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    if (snap.exists) {
      const { token, portraits, counts } = snap.data() as FriendPoll;
      if (command.action === "end" && token === command.token) {
        transaction.delete(ref);
        return null;
      }
      return { token, portraits, counts };
    }
    if (command.action !== "create") return null;
    const poll = { token: crypto.randomUUID(), portraits: command.portraits, counts: [0, 0, 0] };
    transaction.create(ref, { ...poll, voters: [] });
    return poll;
  });
}

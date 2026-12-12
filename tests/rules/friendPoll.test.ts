import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { adminDb } from "@/firebase/firebaseAdmin";
import { manageFriendPoll } from "@/lib/friendPoll";
import { getBallot, recordVote } from "@/lib/friendPollServer";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => ({ uid: "host" }) }));
vi.mock("@/firebase/firebaseAdmin", async () => {
  const { Firestore } = await import("firebase-admin/firestore");
  return { adminDb: new Firestore({ projectId: "demo-ikigaifinder", host: "127.0.0.1:8085", ssl: false }) };
});

const portraits = ["Host", "Teacher", "Storyteller"].map((title) => ({
  title, statement: `My ikigai is to be a ${title}`, qualities: ["Patient", "Kind", "Curious"],
}));
const ref = adminDb.doc("_friendPolls/host");
const create = () => manageFriendPoll("host", { action: "create", portraits });
const read = () => manageFriendPoll("host", { action: "read" });

beforeEach(async () => { await ref.delete(); });
afterAll(() => adminDb.terminate());

it("keeps the invitation frozen, dedupes concurrent votes and only returns counts to the owner", async () => {
  const poll = await create();
  const token = poll!.token;
  expect(await getBallot(token)).toEqual(portraits);
  expect(await manageFriendPoll("host", { action: "create", portraits: [...portraits].reverse() })).toEqual(poll);
  const vote = { token, choice: 1, voter: crypto.randomUUID() };
  expect(await recordVote(vote, "host")).toBe("owner");
  const replies = await Promise.all([recordVote(vote, null), recordVote(vote, null)]);
  expect(replies.sort()).toEqual(["already", "recorded"]);
  expect(await recordVote({ ...vote, voter: crypto.randomUUID() }, "someone")).toBe("recorded");
  expect(await read()).toEqual({ token, portraits, counts: [0, 2, 0] });
  expect(await getBallot(token)).toEqual(portraits);
  expect(JSON.stringify((await ref.get()).data())).not.toContain(vote.voter);
});

it("revokes both reading and voting, and a stale tab cannot end the replacement", async () => {
  const token = (await create())!.token;
  await expect(manageFriendPoll("someone", { action: "end", token })).rejects.toThrow();
  expect(await manageFriendPoll("host", { action: "end", token })).toBeNull();
  expect(await getBallot(token)).toBeNull();
  expect(await recordVote({ token, choice: 0, voter: crypto.randomUUID() }, null)).toBe("closed");
  const next = await create();
  expect(next!.token).not.toBe(token);
  expect(await manageFriendPoll("host", { action: "end", token })).toEqual(next);
  expect(await read()).toEqual(next);
});

it("caps writes per invitation", async () => {
  const token = (await create())!.token;
  await ref.update({ voters: Array.from({ length: 100 }, () => crypto.randomUUID()), counts: [100, 0, 0] });
  expect(await recordVote({ token, choice: 2, voter: crypto.randomUUID() }, null)).toBe("full");
  expect((await read())?.counts).toEqual([100, 0, 0]);
});

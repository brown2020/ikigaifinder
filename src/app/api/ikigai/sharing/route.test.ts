import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { setDoc, remove, commit, viewer } = vi.hoisted(() => ({
  setDoc: vi.fn(), remove: vi.fn(), commit: vi.fn(), viewer: { uid: null as string | null },
}));

vi.mock("@/lib/auth/session-server", () => ({ getOptionalServerUid: async () => viewer.uid }));
vi.mock("@/firebase/firebaseAdmin", () => {
  const batch = { update: setDoc, delete: remove, commit, get: () => ({ get: () => "generated/alice/card.png" }) };
  const chain = {
    doc: (path: string) => path,
    batch: () => batch, runTransaction: (callback: (tx: typeof batch) => unknown) => callback(batch),
  };
  return { adminDb: chain };
});

const { PATCH } = await import("./route");

const patch = (body: unknown) =>
  PATCH(new NextRequest("http://localhost/api/ikigai/sharing", { method: "PATCH", body: JSON.stringify(body) }));

describe("PATCH /api/ikigai/sharing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    viewer.uid = null;
  });

  it("rejects callers without a verified session", async () => {
    const res = await patch({ userId: "alice", sharable: true });
    expect(res.status).toBe(401);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("refuses to change someone else's sharing", async () => {
    viewer.uid = "mallory";
    const res = await patch({ userId: "alice", sharable: true });
    expect(res.status).toBe(403);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("rejects malformed bodies", async () => {
    viewer.uid = "alice";
    const res = await patch({ userId: "alice", sharable: "yes" });
    expect(res.status).toBe(400);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("lets owners change their own sharing", async () => {
    viewer.uid = "alice";
    const res = await patch({ userId: "alice", sharable: true });
    expect(res.status).toBe(200);
    expect(setDoc).toHaveBeenCalledWith("ikigaiUsers/alice/ikigai/main", { ikigaiSharableUrl: true });
    expect(remove).not.toHaveBeenCalled();
  });

  it("will not publish a different card from the one reviewed", async () => {
    viewer.uid = "alice";
    expect((await patch({ userId: "alice", sharable: true, coverImage: "old" })).status).toBe(409);
    expect(setDoc).not.toHaveBeenCalled();
  });

  it("unpublishes and withdraws gallery approval together", async () => {
    viewer.uid = "alice";
    expect((await patch({ userId: "alice", sharable: false })).status).toBe(200);
    expect(setDoc).toHaveBeenCalledWith("ikigaiUsers/alice/ikigai/main", { ikigaiSharableUrl: false });
    expect(remove).toHaveBeenCalledWith("_ikigaiGallery/alice");
    expect(commit).toHaveBeenCalledOnce();
  });
});

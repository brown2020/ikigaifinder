import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/firebase/firebaseAdmin", () => ({
  adminAuth: { verifyIdToken, createSessionCookie: async () => "session" },
}));

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["reviewer", "reviewer", true],
  ["reviewer", "member", false],
  ["", "reviewer", false],
] as const)("returns menu visibility for configured %s and verified %s", async (configured, uid, expected) => {
  vi.stubEnv("ADMIN_UID", configured);
  verifyIdToken.mockResolvedValueOnce({ uid });
  const response = await POST(new NextRequest("http://localhost/api/auth/session", {
    method: "POST", body: JSON.stringify({ idToken: "token", uid: "reviewer", isAdmin: true }),
  }));
  expect(await response.json()).toEqual({ ok: true, isAdmin: expected });
  expect(response.headers.get("set-cookie")).toContain("HttpOnly");
});

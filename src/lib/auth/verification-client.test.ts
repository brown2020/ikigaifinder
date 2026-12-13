import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { useAuthStore } from "@/zustand/useAuthStore";
import { refreshVerification, sendVerification } from "./verification-client";

const { auth, getIdToken, reload, sendEmailVerification, requestVerificationEmail } = vi.hoisted(() => ({
  auth: { currentUser: null as User | null }, getIdToken: vi.fn(), reload: vi.fn(),
  sendEmailVerification: vi.fn(), requestVerificationEmail: vi.fn(),
}));
vi.mock("@/firebase/firebaseClient", () => ({ auth }));
vi.mock("firebase/auth", () => ({ getIdToken, reload, sendEmailVerification }));
vi.mock("@/lib/verificationEmail", () => ({ requestVerificationEmail }));

beforeEach(() => {
  auth.currentUser = { uid: "member", emailVerified: false, email: "member@example.org" } as User;
  useAuthStore.getState().setAuthDetails({ uid: "member" });
});

afterEach(() => {
  useAuthStore.getState().clearAuthDetails();
  vi.resetAllMocks();
});

it("does not continue until Firebase confirms the email, then refreshes the token and account state", async () => {
  expect(await refreshVerification("member")).toBe(false);
  expect(getIdToken).not.toHaveBeenCalled();
  reload.mockImplementationOnce(async (user) => Object.assign(user, { emailVerified: true, email: "new@example.org" }));
  expect(await refreshVerification("member")).toBe(true);
  expect(getIdToken).toHaveBeenCalledWith(auth.currentUser, true);
  expect(useAuthStore.getState()).toMatchObject({ authEmailVerified: true, authEmail: "new@example.org" });
});

it("ignores late results after changing accounts", async () => {
  reload.mockImplementationOnce(async (user) => Object.assign(user, { emailVerified: true }));
  getIdToken.mockImplementationOnce(async () => useAuthStore.getState().setAuthDetails({ uid: "other" }));
  expect(await refreshVerification("member")).toBe(false);
  expect(useAuthStore.getState().authEmailVerified).toBe(false);
});

it("only falls back to Firebase for the same account when explicitly requested", async () => {
  const user = auth.currentUser!;
  requestVerificationEmail.mockResolvedValueOnce({ sent: true }).mockResolvedValueOnce({ error: "Wait" })
    .mockResolvedValue({ useFirebase: true });
  expect(await sendVerification(user)).toBeNull();
  expect(await sendVerification(user)).toBe("Wait");
  expect(sendEmailVerification).not.toHaveBeenCalled();
  expect(await sendVerification(user)).toBeNull();
  auth.currentUser = null;
  expect(await sendVerification(user)).not.toBeNull();
  expect(sendEmailVerification).toHaveBeenCalledExactlyOnceWith(user);
});

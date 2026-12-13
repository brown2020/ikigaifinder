import { expect, it, vi } from "vitest";
import { directoryDetail } from "@/lib/adminDirectory";
import { verificationRecipients, verificationStatus, verificationSummary } from "./verificationRecipients";

const { getUsers } = vi.hoisted(() => ({ getUsers: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/firebase/firebaseAdmin", () => ({
  adminAuth: { getUsers },
  adminDb: {
    doc: (path: string) => path,
    getAll: async () => [
      { exists: true, data: () => ({ authEmail: "fallback@example.org" }) },
      { get: () => ({ email: "profile@example.org", contactEmail: "contact@example.org" }) },
      { data: () => ({}) },
    ],
  },
}));

async function account(uid: string, email?: string, changes = {}) {
  getUsers.mockResolvedValueOnce({ users: uid === "former" ? [] : [
    { uid, email, emailVerified: false, disabled: false, metadata: {}, providerData: [], ...changes },
  ] });
  return (await directoryDetail(uid))!;
}

it("reviews only unique active unverified Auth addresses, never saved or placeholder emails", async () => {
  const member = await account("member", "Member@example.org");
  const fallback = await account("no-email");
  expect(fallback.email).toBe("fallback@example.org");
  expect(verificationStatus(fallback)).toBe("No valid sign-in email");
  const verified = await account("verified", "verified@example.org", { emailVerified: true });
  expect(verificationStatus(verified)).toBe("Verified");
  expect(verificationStatus(member)).toBe("Unverified");

  const reviewed = [{ uid: "member", expectedEmail: "Member@example.org" }];
  expect(verificationRecipients([member])).toEqual(reviewed);
  expect(verificationRecipients([
    member, fallback, verified,
    await account("former"),
    await account("disabled", "disabled@example.org", { disabled: true }),
    await account("duplicate", "member@example.org"),
    await account("invalid", "no email"),
    await account("placeholder", "unknown@example.invalid"),
  ])).toEqual(reviewed);
});

it("shows both percentages, with no percentage when there is no denominator", () => {
  expect(verificationSummary({ verified: 1, unverified: 2 }))
    .toBe("3 sign-in emails · 1 verified (33.3%) · 2 unverified (66.7%)");
  expect(verificationSummary({ verified: 0, unverified: 0 })).toBe("No sign-in emails to count.");
});

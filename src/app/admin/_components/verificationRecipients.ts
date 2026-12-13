import type { AdminUserPage } from "@/types";

export type DirectoryUser = AdminUserPage["users"][number];

export function verificationStatus(user: DirectoryUser) {
  if (user.state === "Auth account missing") return user.state;
  if (!user.signInEmail) return "No valid sign-in email";
  return user.emailVerified ? "Verified" : "Unverified";
}

export function verificationSummary({ verified, unverified }: AdminUserPage["verification"]) {
  const total = verified + unverified;
  if (!total) return "No sign-in emails to count.";
  const percent = (count: number) => `${Number((count * 100 / total).toFixed(1))}%`;
  return `${total} sign-in ${total === 1 ? "email" : "emails"} · ${verified} verified (${percent(verified)}) · ${unverified} unverified (${percent(unverified)})`;
}

export function verificationRecipients(users: DirectoryUser[]) {
  const addresses = new Set<string>();
  return users.flatMap(({ uid, signInEmail, emailVerified, state }) => {
    if (state !== "Active" || !signInEmail || emailVerified !== false) return [];
    const key = signInEmail.toLowerCase();
    if (addresses.has(key)) return [];
    addresses.add(key);
    return [{ uid, expectedEmail: signInEmail }];
  });
}

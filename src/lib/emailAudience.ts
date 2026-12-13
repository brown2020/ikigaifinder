import "server-only";

import type { UserRecord } from "firebase-admin/auth";
import { z } from "zod";
import { adminAuth, adminDb } from "@/firebase/firebaseAdmin";
import { adminEmailSchema, type EmailAudience, type GroupEmail } from "@/lib/validation";
import { savedCoverPath } from "@/utils/storageUrl";

type Account = Pick<UserRecord, "uid" | "email" | "emailVerified" | "disabled" | "metadata">;
type Recipient = { uid: string; expectedEmail: string; published: boolean; token?: string };
const present = (value: unknown) => typeof value === "string" && !!value.trim();
const matches = (choice: EmailAudience["purpose"], value: boolean) => choice === "any" || (choice === "yes") === value;
const timestamp = (value: unknown) =>
  value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function" ? value.toMillis() : 0;

async function statuses(accounts: Account[], filter: EmailAudience, checkPublication: boolean) {
  const fields = {
    root: filter.inactive !== "any" ? ["lastSignIn"] : [],
    profile: [filter.purpose !== "any" && "profile.purposeId", filter.moonshot !== "any" && "profile.moonshotId"],
    journey: [
      filter.inactive !== "any" && "updatedAt", filter.purpose !== "any" && "ikigaiSelected.ikigai",
      filter.image !== "any" && "ikigaiImage", (filter.card !== "any" || checkPublication) && "ikigaiCoverImage",
      checkPublication && "ikigaiSharableUrl",
    ],
    preference: filter.kind === "reminder" ? ["email", "token"] : [],
  };
  const paths = (uid: string) => ({
    root: `ikigaiUsers/${uid}`, profile: `ikigaiUsers/${uid}/settings/profile`,
    journey: `ikigaiUsers/${uid}/ikigai/main`, preference: `_journeyReminders/${uid}`,
  });
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  const docs = new Map<string, FirebaseFirestore.DocumentSnapshot>();
  await Promise.all(keys.map(async (key) => {
    const fieldMask = fields[key].flatMap((field) => field ? [field] : []);
    if (!fieldMask.length) return;
    const refs = accounts.map(({ uid }) => adminDb.doc(paths(uid)[key]));
    for (const doc of await adminDb.getAll(...refs, { fieldMask })) docs.set(doc.ref.path, doc);
  }));
  return (account: Account) => {
    const { uid, metadata, email } = account;
    const path = paths(uid);
    const profile = docs.get(path.profile);
    const journey = docs.get(path.journey);
    const preference = docs.get(path.preference);
    const lastActive = Math.max(
      Date.parse(metadata.creationTime) || 0, Date.parse(metadata.lastSignInTime) || 0,
      timestamp(docs.get(path.root)?.get("lastSignIn")), timestamp(journey?.get("updatedAt")),
    );
    const card = !!savedCoverPath(uid, journey?.get("ikigaiCoverImage"));
    return {
      lastActive,
      purpose: present(journey?.get("ikigaiSelected.ikigai")) || present(profile?.get("profile.purposeId")),
      moonshot: present(profile?.get("profile.moonshotId")),
      image: !!savedCoverPath(uid, journey?.get("ikigaiImage")),
      card, published: card && journey?.get("ikigaiSharableUrl") === true,
      token: preference?.get("email") === email ? z.uuid().safeParse(preference?.get("token")).data : undefined,
    };
  };
}

/** A preview scans all Auth pages. Sending reads only the reviewed accounts, with fresh status and consent. */
export async function emailAudience(filter: EmailAudience, reviewed?: GroupEmail["recipients"], includeLinks = false) {
  const recipients = new Map<string, Recipient>();
  const cutoff = filter.inactive === "any" ? null : Date.now() - Number(filter.inactive) * 86_400_000;
  const counts = { matching: 0, unavailable: 0, notSubscribed: 0, duplicate: 0 };
  async function collect(records: Account[]) {
    const accounts = records.filter(({ uid }) => !uid.includes("/"));
    if (!accounts.length) return;
    const status = await statuses(accounts, filter, includeLinks || filter.published !== "any");
    for (const account of accounts) {
      const row = status(account);
      if (cutoff && (!row.lastActive || row.lastActive > cutoff)) continue;
      if (!matches(filter.purpose, row.purpose) || !matches(filter.moonshot, row.moonshot) ||
          !matches(filter.image, row.image) || !matches(filter.card, row.card) || !matches(filter.published, row.published)) continue;
      counts.matching++;
      const email = adminEmailSchema.shape.expectedEmail.safeParse(account.email).data;
      if (!email || account.disabled || !account.emailVerified) { counts.unavailable++; continue; }
      if (filter.kind === "reminder" && !row.token) { counts.notSubscribed++; continue; }
      const key = email.toLowerCase();
      if (recipients.has(key)) { counts.duplicate++; continue; }
      recipients.set(key, { uid: account.uid, expectedEmail: email, published: row.published, token: row.token });
    }
  }
  if (reviewed) {
    const { users } = await adminAuth.getUsers(reviewed.map(({ uid }) => ({ uid })));
    await collect(users);
  } else {
    let token: string | undefined;
    do {
      const page = await adminAuth.listUsers(250, token);
      await collect(page.users);
      token = page.pageToken;
    } while (token);
  }
  return { ...counts, recipients: [...recipients.values()].sort((a, b) => a.uid.localeCompare(b.uid)) };
}

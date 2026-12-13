import "server-only";
import type { UserRecord } from "firebase-admin/auth";
import type { DocumentData, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/firebase/firebaseAdmin";
import { verificationAddressSchema } from "@/lib/validation";
import type { AdminUserDetail, AdminUserPage } from "@/types";
import { cardFileInfo } from "@/utils/cardFile";
import { savedCoverPath } from "@/utils/storageUrl";

const rootFields = ["authDisplayName", "authEmail", "selectedName", "displayName", "email", "lastSignIn"];
const summaryFields = [
  "profile.firstName", "profile.lastName", "profile.displayName", "profile.email",
  "ikigaiSelected.ikigai", "ikigaiCoverImage", "ikigaiSharableUrl",
];
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const time = (value?: string) => value && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
type Identity = Pick<UserRecord, "uid" | "displayName" | "email" | "emailVerified" | "disabled" | "metadata">;
type DirectoryUser = AdminUserPage["users"][number];

function summary(uid: string, account?: Identity, root?: DocumentData, profile?: DocumentData, card?: DocumentData): DirectoryUser {
  const image = savedCoverPath(uid, card?.ikigaiCoverImage);
  // Saved addresses are searchable, but only a live Auth address has verification status.
  const signInEmail = verificationAddressSchema.safeParse(account?.email).data ?? null;
  return {
    uid,
    name: [text(profile?.firstName), text(profile?.lastName)].filter(Boolean).join(" ") ||
      text(profile?.displayName) || text(root?.selectedName) || text(account?.displayName) ||
      text(root?.authDisplayName) || text(root?.displayName) || "Unnamed account",
    email: account?.email || text(root?.authEmail) || text(root?.email) || text(profile?.email),
    signInEmail,
    emailVerified: !!signInEmail && account?.emailVerified === true,
    signup: time(account?.metadata.creationTime),
    login: time(account?.metadata.lastSignInTime) ??
      (typeof root?.lastSignIn?.toMillis === "function" ? root.lastSignIn.toMillis() : null),
    state: !account ? "Auth account missing" : account.disabled ? "Disabled" : "Active",
    statementSaved: !!text(card?.ikigaiSelected?.ikigai),
    imageSaved: !!image,
    cardFormat: image ? (cardFileInfo(image, 0).isCurrent ? "current" : "legacy") : null,
    published: !!image && card?.ikigaiSharableUrl === true,
  };
}

async function identities() {
  const accounts = new Map<string, Identity>();
  let token: string | undefined;
  do {
    const page = await adminAuth.listUsers(1000, token);
    for (const { uid, displayName, email, emailVerified, disabled, metadata } of page.users) {
      accounts.set(uid, { uid, displayName, email, emailVerified, disabled, metadata });
    }
    token = page.pageToken;
  } while (token);
  return accounts;
}

async function userRoots() {
  const roots = new Map<string, DocumentData>();
  const query = adminDb.collection("ikigaiUsers").select(...rootFields).limit(500);
  let cursor: QueryDocumentSnapshot | undefined;
  for (;;) {
    const page = await (cursor ? query.startAfter(cursor) : query).get();
    for (const doc of page.docs) roots.set(doc.id, doc.data());
    if (page.size < 500) return roots;
    cursor = page.docs.at(-1);
  }
}

const refs = (uid: string) => ["settings/profile", "ikigai/main"].map((suffix) => adminDb.doc(`ikigaiUsers/${uid}/${suffix}`));

/** Resolve only the visible curation page. Account attribution never goes into the public gallery. */
export async function galleryOwners(uids: string[]) {
  if (!uids.length) return [];
  const [accounts, docs] = await Promise.all([
    adminAuth.getUsers(uids.map((uid) => ({ uid }))),
    adminDb.getAll(...uids.flatMap((uid) => [
      adminDb.doc(`ikigaiUsers/${uid}`), adminDb.doc(`ikigaiUsers/${uid}/settings/profile`),
    ]), { fieldMask: [...rootFields, "profile.firstName", "profile.lastName", "profile.displayName", "profile.email"] }),
  ]);
  const users = new Map(accounts.users.map((account) => [account.uid, account]));
  return uids.map((uid, index) => {
    const { name, email } = summary(uid, users.get(uid), docs[index * 2].data(), docs[index * 2 + 1].get("profile"));
    return { owner: name, email };
  });
}

async function readDirectory() {
  const [accounts, roots] = await Promise.all([identities(), userRoots()]);
  const ids = [...new Set([...accounts.keys(), ...roots.keys()])];
  const users: DirectoryUser[] = [];
  const valid = ids.filter((uid) => !uid.includes("/"));
  for (const uid of accounts.keys()) {
    if (uid.includes("/")) users.push(summary(uid, accounts.get(uid)));
  }
  // Keep at most three bounded Firestore batches in flight even for large directories.
  let offset = 0;
  async function readNext(): Promise<void> {
    const batch = valid.slice(offset, offset + 200);
    offset += 200;
    if (!batch.length) return;
    const docs = await adminDb.getAll(...batch.flatMap(refs), { fieldMask: summaryFields });
    batch.forEach((uid, index) => {
      users.push(summary(uid, accounts.get(uid), roots.get(uid), docs[index * 2].get("profile"), docs[index * 2 + 1].data()));
    });
    return readNext();
  }
  await Promise.all(Array.from({ length: 3 }, readNext));
  return { users, synced: Date.now() };
}

// Keep only summary fields in this server instance; never cache authorization or private previews.
let snapshot: (Awaited<ReturnType<typeof readDirectory>> & { stale: boolean }) | undefined;
let loading: ReturnType<typeof readDirectory> | undefined;
export async function directorySnapshot(refresh: boolean) {
  if (!refresh && snapshot && Date.now() - snapshot.synced < 300_000) return snapshot;
  loading ??= readDirectory().finally(() => { loading = undefined; });
  try {
    snapshot = { ...await loading, stale: false };
  } catch (error) {
    if (!snapshot || Date.now() - snapshot.synced > 900_000) throw error;
    snapshot.stale = true;
  }
  return snapshot;
}

export async function directoryDetail(uid: string): Promise<(AdminUserDetail & DirectoryUser) | null> {
  const [accounts, [root, settings, journey]] = await Promise.all([
    adminAuth.getUsers([{ uid }]),
    uid.includes("/") ? [] : adminDb.getAll(adminDb.doc(`ikigaiUsers/${uid}`), ...refs(uid), {
      fieldMask: [...rootFields, ...summaryFields, "profile.title", "profile.organization", "profile.location", "profile.contactEmail"],
    }),
  ]);
  const account = accounts.users[0];
  if (!account && !root?.exists) return null;
  const profile = settings?.get("profile");
  const card = journey?.data();
  return {
    ...summary(uid, account, root?.data(), profile, card),
    providers: account?.providerData.map((provider) => provider.providerId) ?? [],
    title: text(profile?.title), organization: text(profile?.organization),
    location: text(profile?.location), contactEmail: text(profile?.contactEmail),
    statement: text(card?.ikigaiSelected?.ikigai),
    preview: savedCoverPath(uid, card?.ikigaiCoverImage) ? `/api/admin/users/${encodeURIComponent(uid)}/cover` : null,
  };
}

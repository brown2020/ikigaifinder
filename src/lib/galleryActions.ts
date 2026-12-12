"use server";

import { z } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";
import { isAdmin } from "@/lib/auth/admin";
import { requireAuth } from "@/lib/auth/session-server";
import { ownerGalleryStatus, reviewCard, submitCard } from "@/lib/gallery";
import { getIkigaiSummary } from "@/lib/ikigaiServer";

const owner = z.string().regex(/^[a-zA-Z0-9]{1,128}$/);

export async function publicationStatus(uid: string) {
  const session = await requireAuth();
  if (session.uid !== uid || !owner.safeParse(uid).success) return null;
  const { sharable, coverImage } = await getIkigaiSummary(uid);
  return { sharable, coverImage, gallery: sharable ? await ownerGalleryStatus(uid) : "none" as const };
}

export async function setGallerySubmission(uid: string, image: string | null) {
  const session = await requireAuth();
  if (session.uid !== uid || !owner.safeParse(uid).success) return null;
  if (image === null) {
    await adminDb.doc(`_ikigaiGallery/${uid}`).delete();
    return "none";
  }
  if (!z.string().min(1).max(4096).safeParse(image).success) return null;
  return submitCard(uid, image);
}

const decision = z.strictObject({
  uid: owner,
  version: z.string().regex(/^\d{13}-[0-9a-f-]{36}$/),
  feature: z.boolean(),
});

export async function curateCard(input: z.infer<typeof decision>) {
  const session = await requireAuth();
  if (!isAdmin(session.uid)) return false;
  const parsed = decision.safeParse(input);
  if (!parsed.success) return false;
  const { uid, version, feature } = parsed.data;
  return reviewCard(uid, version, feature);
}

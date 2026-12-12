"use server";

import { z } from "zod";
import { isAdmin } from "@/lib/auth/admin";
import { requireAuth } from "@/lib/auth/session-server";
import { reviewCard } from "@/lib/gallery";
import { getIkigaiSummary } from "@/lib/ikigaiServer";

const owner = z.string().regex(/^[a-zA-Z0-9]{1,128}$/);

export async function publicationStatus(uid: string) {
  const session = await requireAuth();
  if (session.uid !== uid || !owner.safeParse(uid).success) return null;
  const { sharable, coverImage } = await getIkigaiSummary(uid);
  return { sharable, coverImage };
}

const decision = z.strictObject({
  uid: owner,
  version: z.string().regex(/^[a-f0-9]{64}$/),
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

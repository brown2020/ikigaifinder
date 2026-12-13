import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/firebase/firebaseAdmin";
import { getOptionalServerUid } from "@/lib/auth/session-server";
import { emailVerificationError } from "@/lib/auth/verified-email";
import { mediaUrlForPath, savedCoverPath } from "@/utils/storageUrl";

export const maxDuration = 60;

const UpdateSharingSchema = z.object({
  userId: z.string().min(1).max(128).regex(/^[^/]+$/),
  sharable: z.boolean(),
  coverImage: z.string().max(4096).optional(),
});

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const viewerUid = await getOptionalServerUid();
  if (!viewerUid) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = UpdateSharingSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  const { userId, sharable } = parsed.data;
  if (viewerUid !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const docRef = adminDb.doc(`ikigaiUsers/${userId}/ikigai/main`);

  if (sharable) {
    const denied = await emailVerificationError(viewerUid);
    if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

    const published = await adminDb.runTransaction(async (tx) => {
      const stored = (await tx.get(docRef)).get("ikigaiCoverImage");
      const path = savedCoverPath(userId, stored);
      if (!path || (parsed.data.coverImage !== undefined && parsed.data.coverImage !== mediaUrlForPath(path))) return false;
      tx.update(docRef, { ikigaiSharableUrl: true });
      return true;
    });
    if (!published) return NextResponse.json({ error: "Refresh and review your saved card." }, { status: 409 });
  } else {
    const batch = adminDb.batch();
    batch.update(docRef, { ikigaiSharableUrl: false });
    batch.delete(adminDb.doc(`_ikigaiGallery/${userId}`));
    await batch.commit();
  }

  return NextResponse.json({ ok: true, ikigaiSharableUrl: sharable });
}

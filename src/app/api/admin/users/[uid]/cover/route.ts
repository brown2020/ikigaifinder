import { adminSession } from "@/lib/auth/admin";
import { adminDb } from "@/firebase/firebaseAdmin";
import { savedCoverPath } from "@/utils/storageUrl";
import { readStoredObject } from "@/lib/mediaRead";

export const maxDuration = 120;

export async function GET(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!(await adminSession())) return new Response(null, { status: 403, headers });
  const { uid } = await params;
  if (!uid || uid.includes("/") || uid.length > 128) return new Response(null, { status: 400, headers });
  try {
    const [card] = await adminDb.getAll(adminDb.doc(`ikigaiUsers/${uid}/ikigai/main`), { fieldMask: ["ikigaiCoverImage"] });
    const path = savedCoverPath(uid, card.get("ikigaiCoverImage"));
    if (!path) return new Response(null, { status: 404, headers });
    const generation = new URL(request.url).searchParams.get("generation");
    const media = generation ? await readStoredObject(path, undefined, generation) : await readStoredObject(path);
    if (!media.ok) return new Response(null, { status: media.status, headers });
    return new Response(new Uint8Array(media.body.bytes), {
      headers: { ...headers, "Content-Type": media.body.contentType },
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

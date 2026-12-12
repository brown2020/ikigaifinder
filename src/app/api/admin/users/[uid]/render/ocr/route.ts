import { z } from "zod";
import { adminSession } from "@/lib/auth/admin";
import { readCardStatement } from "@/lib/cardOcr";
import { originalCard } from "@/lib/cardRenders";
import { readStoredObject } from "@/lib/mediaRead";

export const maxDuration = 120;
const headers = { "Cache-Control": "private, no-store" };
const failure = (status: number) => new Response(null, { status, headers });

export async function POST(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  if (!(await adminSession())) return failure(403);
  const uid = z.string().regex(/^[a-zA-Z0-9]{1,128}$/).safeParse((await params).uid);
  const revision = z.string().regex(/^[a-f0-9]{64}$/).safeParse(request.headers.get("x-card-revision"));
  if (!uid.success || !revision.success) return failure(400);
  try {
    const original = await originalCard(uid.data, revision.data);
    if (!original || original === "current") return failure(409);
    const media = await readStoredObject(original.card.path);
    if (!media.ok) return failure(media.status);
    return Response.json({ statement: await readCardStatement(media.body.bytes) }, { headers });
  } catch {
    return failure(503);
  }
}

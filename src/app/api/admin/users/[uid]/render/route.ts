import sharp from "sharp";
import { z } from "zod";
import { adminSession } from "@/lib/auth/admin";
import { prepareRender, replaceRender } from "@/lib/cardRenders";
import { readBounded } from "@/lib/mediaBytes";
import { readStoredObject } from "@/lib/mediaRead";
import { cardArtworkSchema, cardRecoverySchema } from "@/lib/validation";
import type { CardRecovery } from "@/types";

export const maxDuration = 120;

type Context = { params: Promise<{ uid: string }> };
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failure = (status: number) => new Response(null, { status, headers });
const alreadyCurrent = () => new Response(null, { status: 409, headers: { ...headers, "X-Card-Current": "1" } });
const target = z.object({ uid: z.string().regex(/^[a-zA-Z0-9]{1,128}$/), version: z.string().regex(/^[a-f0-9]{64}$/) });

export async function GET(request: Request, { params }: Context) {
  if (!(await adminSession())) return failure(403);
  const input = target.safeParse({ uid: (await params).uid, version: request.headers.get("x-card-revision") });
  const artwork = cardArtworkSchema.or(z.literal("auto")).nullable().safeParse(request.headers.get("x-card-background"));
  if (!input.success || !artwork.success) return failure(400);
  try {
    const render = await prepareRender(input.data.uid, input.data.version, artwork.data ?? undefined);
    if (render === "current") return alreadyCurrent();
    if ("error" in render) return Response.json({ error: render.error }, { status: 409, headers });
    const responseHeaders = {
      ...headers, "X-Card-Version": render.version, "X-Original-Generation": render.previous,
      ...(render.historyId && { "X-Card-History": render.historyId }),
      ...("fallback" in render && { "X-Card-Fallback": "forest" }),
    };
    if ("restored" in render && Buffer.isBuffer(render.restored)) {
      return new Response(new Uint8Array(render.restored), {
        headers: { ...responseHeaders, "X-Card-Fallback": "restored", "Content-Type": "image/png" },
      });
    }
    if (!render.background) return new Response(null, { status: 204, headers: responseHeaders });
    const media = await readStoredObject(render.background, undefined, render.generation);
    if (!media.ok) return failure(media.status);
    return new Response(new Uint8Array(media.body.bytes), {
      headers: { ...responseHeaders, "Content-Type": media.body.contentType },
    });
  } catch {
    return failure(503);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (!(await adminSession())) return failure(403);
  const input = target.safeParse({ uid: (await params).uid, version: request.headers.get("x-card-version") });
  const type = request.headers.get("content-type") ?? "";
  const single = type.startsWith("multipart/form-data;");
  if (!input.success || (!single && type !== "image/png")) return failure(400);
  const maxImage = 4 * 1024 * 1024;
  const limit = maxImage + (single ? 16384 : 0);
  if (!request.body || Number(request.headers.get("content-length")) > limit) return failure(413);
  let png: Buffer;
  let recovery: CardRecovery | undefined;
  try {
    let bytes = await readBounded(request.body, limit);
    if (!bytes) return failure(413);
    if (single) {
      const form = await new Response(new Uint8Array(bytes), { headers: { "Content-Type": type } }).formData();
      const file = form.get("image");
      const details = cardRecoverySchema.safeParse({
        statement: form.get("statement"), artwork: form.get("artwork"), historyId: form.get("historyId") ?? undefined,
      });
      if (!details.success || !(file instanceof File) || file.type !== "image/png") return failure(400);
      if (file.size > maxImage) return failure(413);
      recovery = details.data;
      bytes = Buffer.from(await file.arrayBuffer());
    }
    const image = sharp(bytes, { limitInputPixels: 1080 ** 2 });
    const info = await image.metadata();
    if (info.format !== "png" || info.width !== 1080 || info.height !== 1080) return failure(422);
    png = await image.png().toBuffer();
  } catch {
    return failure(422);
  }
  try {
    const saved = await replaceRender(input.data.uid, input.data.version, png, recovery);
    if (saved === "current") return alreadyCurrent();
    return saved ? new Response(null, { status: 204, headers }) : failure(409);
  } catch {
    return failure(503);
  }
}

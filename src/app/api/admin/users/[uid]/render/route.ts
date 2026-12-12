import sharp from "sharp";
import { z } from "zod";
import { adminSession } from "@/lib/auth/admin";
import { prepareRender, replaceRender } from "@/lib/cardRenders";
import { readBounded } from "@/lib/mediaBytes";
import { readStoredObject } from "@/lib/mediaRead";

export const maxDuration = 120;

type Context = { params: Promise<{ uid: string }> };
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const failure = (status: number) => new Response(null, { status, headers });
const alreadyCurrent = () => new Response(null, { status: 409, headers: { ...headers, "X-Card-Current": "1" } });
const target = z.object({ uid: z.string().regex(/^[a-zA-Z0-9]{1,128}$/), version: z.string().regex(/^[a-f0-9]{64}$/) });

export async function GET(request: Request, { params }: Context) {
  if (!(await adminSession())) return failure(403);
  const input = target.safeParse({ uid: (await params).uid, version: request.headers.get("x-card-revision") });
  if (!input.success) return failure(400);
  try {
    const render = await prepareRender(input.data.uid, input.data.version);
    if (render === "current") return alreadyCurrent();
    if (!render) return failure(409);
    const responseHeaders = { ...headers, "X-Card-Version": render.version };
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
  if (!input.success || request.headers.get("content-type") !== "image/png") return failure(400);
  const limit = 4 * 1024 * 1024;
  if (!request.body || Number(request.headers.get("content-length")) > limit) return failure(413);
  let png: Buffer;
  try {
    const bytes = await readBounded(request.body, limit);
    if (!bytes) return failure(413);
    const image = sharp(bytes, { limitInputPixels: 1080 ** 2 });
    const info = await image.metadata();
    if (info.format !== "png" || info.width !== 1080 || info.height !== 1080) return failure(422);
    png = await image.png().toBuffer();
  } catch {
    return failure(422);
  }
  try {
    const saved = await replaceRender(input.data.uid, input.data.version, png);
    if (saved === "current") return alreadyCurrent();
    return saved ? new Response(null, { status: 204, headers }) : failure(409);
  } catch {
    return failure(503);
  }
}

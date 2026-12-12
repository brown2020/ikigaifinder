import { NextRequest } from "next/server";
import { serveStoredMedia } from "@/lib/serveMedia";
import { parseObjectPath } from "@/utils/storageUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET /api/media?object=generated/{uid}/{file} */
export async function GET(request: NextRequest) {
  const objectPath = request.nextUrl.searchParams.get("object") ?? "";
  const generation = request.nextUrl.searchParams.get("generation") ?? undefined;
  return serveStoredMedia(parseObjectPath(objectPath) ? objectPath : null, false, generation);
}

import { z } from "zod";
import { adminSession } from "@/lib/auth/admin";
import { directoryDetail, directorySnapshot } from "@/lib/adminDirectory";
import { directoryQuery, directoryResults } from "@/lib/directoryQuery";

export const maxDuration = 300;
const detail = z.strictObject({ uid: z.string().min(1).max(128) });
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!(await adminSession())) return json(null, 403);
  const parsed = z.union([detail, directoryQuery]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(null, 400);
  try {
    if ("uid" in parsed.data) {
      const user = await directoryDetail(parsed.data.uid);
      return json(user, user ? 200 : 404);
    }
    const { users, synced, stale } = await directorySnapshot(parsed.data.refresh);
    const result = directoryResults(users, parsed.data);
    return result ? json({ ...result, synced, stale }) : json(null, 400);
  } catch {
    return json(null, 503);
  }
}

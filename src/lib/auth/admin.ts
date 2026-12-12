import "server-only";
import { getOptionalServerUid } from "./session-server";

export function isAdmin(uid: string | null) {
  return Boolean(uid && uid === process.env.ADMIN_UID?.trim());
}

export async function adminSession() {
  const uid = await getOptionalServerUid();
  return isAdmin(uid) ? uid : null;
}

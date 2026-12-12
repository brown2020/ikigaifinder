import { createHash } from "node:crypto";
import { z } from "zod";
import type { AdminUser, AdminUserPage } from "@/types";

const status = z.enum(["any", "yes", "no"]).default("any");
export const directoryQuery = z.strictObject({
  q: z.string().trim().max(128).default(""),
  source: z.enum(["auth", "orphan"]).default("auth"),
  sort: z.enum(["signup-desc", "signup-asc", "login-desc", "login-asc"]).default("signup-desc"),
  complete: status,
  published: status,
  format: z.enum(["all", "current", "legacy"]).default("all"),
  cursor: z.string().min(1).max(2048).optional(),
  refresh: z.boolean().default(false),
});

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().trim();
const cursorSchema = z.object({ key: z.string(), time: z.number().nullable(), uid: z.string() });
const matches = (filter: string, value: boolean) => filter === "any" || (filter === "yes") === value;

export function directoryResults(
  records: AdminUser[], input: z.infer<typeof directoryQuery>
): Pick<AdminUserPage, "users" | "total" | "matching" | "next"> | null {
  const { q, source, sort, complete, published, format, cursor } = input;
  const key = createHash("sha256").update(JSON.stringify([q, source, sort, complete, published, format])).digest("hex");
  const field = sort.startsWith("signup") ? "signup" : "login";
  const direction = sort.endsWith("asc") ? 1 : -1;
  const prefix = normalize(q);
  const rows = records.filter((user) => (source === "orphan") === (user.state === "Auth account missing"));
  const compare = (user: AdminUser, time: number | null, uid: string) => {
    const value = user[field];
    if (value === time) return user.uid === uid ? 0 : user.uid < uid ? -1 : 1;
    if (value === null) return 1;
    if (time === null) return -1;
    return (value - time) * direction;
  };
  const filtered = rows.filter((user) => {
    if (format !== "all" && user.cardFormat !== format) return false;
    if (!matches(complete, user.statementSaved && user.imageSaved) || !matches(published, user.published)) return false;
    if (!prefix || user.uid === q || normalize(user.email).startsWith(prefix)) return true;
    const name = normalize(user.name);
    return name.startsWith(prefix) || name.split(/\s+/).some((part) => part.startsWith(prefix));
  }).sort((a, b) => compare(a, b[field], b.uid));

  let start = 0;
  if (cursor) {
    try {
      const anchor = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
      if (anchor.key !== key) return null;
      start = filtered.findIndex((user) => compare(user, anchor.time, anchor.uid) > 0);
      if (start < 0) start = filtered.length;
    } catch {
      return null;
    }
  }
  const users = filtered.slice(start, start + 100);
  const last = users.at(-1);
  const next = last && start + users.length < filtered.length
    ? Buffer.from(JSON.stringify({ key, time: last[field], uid: last.uid })).toString("base64url") : null;
  return { users, total: rows.length, matching: filtered.length, next };
}

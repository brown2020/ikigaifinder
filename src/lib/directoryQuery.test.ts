import { describe, expect, it } from "vitest";
import { directoryQuery, directoryResults } from "./directoryQuery";
import type { AdminUserPage } from "@/types";

type DirectoryUser = AdminUserPage["users"][number];

function user(uid: string, props: Partial<DirectoryUser> = {}): DirectoryUser {
  return {
    uid, name: "", email: "", signInEmail: props.email || null, emailVerified: false, state: "Active", signup: null, login: null,
    statementSaved: false, imageSaved: false, cardFormat: null, published: false, ...props,
  };
}

const records = [
  user("CaseSensitive", { name: "Ada García", email: "Ada@example.org", signup: 10, login: 20, statementSaved: true, imageSaved: true, cardFormat: "current" }),
  user("b", { signup: 20, login: 10, published: true, imageSaved: true, cardFormat: "legacy" }),
  user("c", { state: "Disabled" }),
  user("d", { state: "Auth account missing" }),
];
const query = (params = {}, rows = records) => directoryResults(rows, directoryQuery.parse(params));

describe("admin directory", () => {
  it("separates orphan records, includes disabled accounts and searches normalized prefixes or exact UIDs", () => {
    expect(query()).toMatchObject({ total: 3, matching: 3, users: [records[1], records[0], records[2]] });
    expect(query({ source: "orphan" })).toMatchObject({ total: 1, users: [records[3]] });
    for (const q of [" ADA G", "garci\u0301", "ADA@EX", "CaseSensitive"]) expect(query({ q })?.users).toEqual([records[0]]);
    for (const q of ["Case", "casesensitive", "example.org"]) expect(query({ q })?.matching).toBe(0);
  });

  it("combines independent filters and always orders unknown dates last", () => {
    expect(query({ format: "legacy" })?.users).toEqual([records[1]]);
    expect(query({ format: "current" })?.users).toEqual([records[0]]);
    expect(query({ format: "current", published: "yes" })?.matching).toBe(0);
    expect(query({ complete: "yes", published: "no" })?.users).toEqual([records[0]]);
    expect(query({ complete: "no", published: "yes" })?.users).toEqual([records[1]]);
    expect(query({ complete: "yes", published: "yes" })?.matching).toBe(0);
    expect(query({ sort: "login-asc" })?.users).toEqual([records[1], records[0], records[2]]);
    expect(query({ sort: "login-desc" })?.users).toEqual([records[0], records[1], records[2]]);
    expect(query({ sort: "signup-asc" })?.users).toEqual([records[0], records[1], records[2]]);
  });

  it("counts valid sign-in emails across the other filters, regardless of the verification filter", () => {
    const rows = [
      user("a", { email: "alpha@example.org", emailVerified: true }),
      user("b", { email: "beta@example.org", state: "Disabled" }),
      user("c", { email: "contact@example.org", signInEmail: null }),
      user("d", { email: "former@example.org", state: "Auth account missing" }),
      user("e", { email: "elsewhere@example.org", published: true }),
    ];
    const verification = { verified: 1, unverified: 1 };
    expect(query({ published: "no" }, rows)).toMatchObject({ matching: 3, verification });
    expect(query({ published: "no", verified: "yes" }, rows)).toMatchObject({ users: [rows[0]], verification });
    expect(query({ published: "no", verified: "no" }, rows)).toMatchObject({ users: [rows[1]], verification });
    expect(query({ q: "al" }, rows)?.verification).toEqual({ verified: 1, unverified: 0 });
    expect(query({ source: "orphan", verified: "no" }, rows)).toMatchObject({
      matching: 0, verification: { verified: 0, unverified: 0 },
    });
    expect(directoryQuery.safeParse({ verified: "unknown" }).success).toBe(false);
  });

  it("counts and sorts before paging and keeps cursor ties stable across pages", () => {
    const rows = Array.from({ length: 203 }, (_, i) => user(`id${i}`, {
      email: `member${i}@example.org`, imageSaved: true, published: i % 2 === 0,
    }));
    const params = { published: "yes" };
    const first = query(params, rows)!;
    expect(first.matching).toBe(102);
    expect(first.total).toBe(203);
    expect(first.users).toHaveLength(100);
    const second = query({ ...params, cursor: first.next }, rows)!;
    expect(first.verification).toEqual({ verified: 0, unverified: 102 });
    expect(second.verification).toEqual(first.verification);
    expect(second.next).toBeNull();
    expect([...first.users, ...second.users].map((u) => u.uid)).toEqual(rows.filter((u) => u.published).map((u) => u.uid).sort());
    expect(query({ cursor: first.next }, rows)).toBeNull();
    expect(query({ ...params, format: "legacy", cursor: first.next }, rows)).toBeNull();
    expect(query({ ...params, verified: "no", cursor: first.next }, rows)).toBeNull();
    expect(query({ cursor: "invalid" })).toBeNull();
  });
});

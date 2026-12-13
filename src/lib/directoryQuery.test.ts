import { describe, expect, it } from "vitest";
import { directoryQuery, directoryResults } from "./directoryQuery";
import type { AdminUser } from "@/types";

function user(uid: string, props: Partial<AdminUser> = {}): AdminUser {
  return {
    uid, name: "", email: "", emailVerified: false, state: "Active", signup: null, login: null,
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

  it("counts and sorts before paging and keeps cursor ties stable across pages", () => {
    const rows = Array.from({ length: 203 }, (_, i) => user(`id${i}`, { imageSaved: true, published: i % 2 === 0 }));
    const params = { published: "yes" };
    const first = query(params, rows)!;
    expect(first.matching).toBe(102);
    expect(first.total).toBe(203);
    expect(first.users).toHaveLength(100);
    const second = query({ ...params, cursor: first.next }, rows)!;
    expect(second.next).toBeNull();
    expect([...first.users, ...second.users].map((u) => u.uid)).toEqual(rows.filter((u) => u.published).map((u) => u.uid).sort());
    expect(query({ cursor: first.next }, rows)).toBeNull();
    expect(query({ ...params, format: "legacy", cursor: first.next }, rows)).toBeNull();
    expect(query({ cursor: "invalid" })).toBeNull();
  });
});

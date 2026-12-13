import { beforeEach, expect, it, vi } from "vitest";
import MyIkigai from "./page";

const { session, summary } = vi.hoisted(() => ({ session: vi.fn(), summary: vi.fn() }));
vi.mock("@/lib/auth/session-server", () => ({ getOptionalServerUid: session }));
vi.mock("@/lib/ikigaiServer", () => ({ getIkigaiSummary: summary }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

beforeEach(() => vi.resetAllMocks());

it("returns signed-out readers to the link after login without looking up a card", async () => {
  session.mockResolvedValue(null);
  await expect(MyIkigai()).rejects.toThrow("/login?redirect=/my-ikigai");
  expect(summary).not.toHaveBeenCalled();
});

it("opens only the signed-in reader’s own card or their dashboard if unfinished", async () => {
  session.mockResolvedValue("reader");
  summary.mockResolvedValueOnce({ coverImage: "card", sharable: false });
  await expect(MyIkigai()).rejects.toThrow("/ikigai/reader");
  expect(summary).toHaveBeenCalledWith("reader");
  summary.mockResolvedValueOnce({ coverImage: null });
  await expect(MyIkigai()).rejects.toThrow("/dashboard");
});

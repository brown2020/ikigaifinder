import { expect, it, vi } from "vitest";
import { readStoredObject } from "./mediaRead";

vi.mock("server-only", () => ({}));
vi.mock("@/firebase/firebaseAdmin", () => ({ adminBucket: {} }));

it("pins gallery downloads to the reviewed version and never streams a replacement", async () => {
  const createReadStream = vi.fn(async function* () { yield Buffer.from("card"); });
  const file = vi.fn(() => ({
    getMetadata: async () => [{ generation: "42", size: 4, contentType: "image/png" }] as [{ generation: string; size: number; contentType: string }],
    createReadStream,
  }));
  const path = "generated/owner/card.png";
  expect(await readStoredObject(path, { file }, "41")).toMatchObject({ ok: false, status: 404 });
  expect(createReadStream).not.toHaveBeenCalled();
  expect(await readStoredObject(path, { file }, "42")).toMatchObject({ ok: true });
  expect(file).toHaveBeenLastCalledWith(path, { generation: "42" });
  expect(createReadStream).toHaveBeenCalledOnce();
});

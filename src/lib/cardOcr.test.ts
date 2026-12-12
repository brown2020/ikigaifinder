import { expect, it, vi } from "vitest";
import { extractStatement } from "@/lib/cardOcr";

vi.mock("server-only", () => ({}));

it("omits the name and date and joins legacy statement lines", () => {
  expect(extractStatement("Example’s Ikigai:\nMy Ikigai is to teach\nnew skills.\nNovember 03, 2025"))
    .toBe("My Ikigai is to teach new skills.");
  expect(extractStatement("My lkigai is 10 teach new skills.\nNo date"))
    .toBe("My Ikigai is to teach new skills.");
});

it("leaves unrecognized cards for manual transcription", () => {
  expect(extractStatement("Example’s Ikigai:\nNovember 03, 2025")).toBe("");
  expect(extractStatement(`My Ikigai is to ${"x".repeat(2000)}`)).toBe("");
});

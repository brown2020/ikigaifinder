import { expect, it } from "vitest";
import { cardFileInfo, cardFileName } from "./cardFile";

it("dates both generations of legacy owner exports without marking them updated", () => {
  const date = new Date("2025-01-30T00:00:00.000Z");
  for (const file of [`${date.getTime()}.png`, `${date.toISOString()}.png`]) {
    expect(cardFileInfo(`generated/owner/${file}`, 0)).toEqual({ savedAt: date.getTime(), isCurrent: false });
  }
  expect(cardFileInfo("generated/owner/old.png", 123)).toEqual({ savedAt: 123, isCurrent: false });
});

it("identifies current layouts by the saved image, not by the date of a later account update", () => {
  const savedAt = 1738195200000;
  const path = `generated/owner/${cardFileName(savedAt, crypto.randomUUID())}`;
  expect(cardFileInfo(path, savedAt + 500)).toEqual({ savedAt, isCurrent: true });
});

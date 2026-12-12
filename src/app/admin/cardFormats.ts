import type { CardFormat } from "@/types";

export const cardFormats = {
  all: "All formats",
  current: "Current format",
  legacy: "Needs re-render",
} satisfies Record<"all" | CardFormat, string>;

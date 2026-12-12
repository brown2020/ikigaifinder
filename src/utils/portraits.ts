import type { IkigaiData, PurposePortrait } from "@/types";
import { displayStatement, FUTURES_PER_RUN } from "./ikigaiList";

export const landscapes = ["valley", "coast", "peaks"];

/** Build exactly the preview the owner can publish, never a spread of an idea. */
export function purposePortraits(ideas: IkigaiData[]): PurposePortrait[] {
  if (ideas.length !== FUTURES_PER_RUN) return [];
  const portraits = ideas.flatMap(({ ikigai, future }) => future ? [{
    title: future.title,
    statement: displayStatement(ikigai),
    qualities: future.qualities ?? [],
  }] : []);
  return portraits.length === FUTURES_PER_RUN ? portraits : [];
}

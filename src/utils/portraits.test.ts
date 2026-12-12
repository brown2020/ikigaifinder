import { describe, expect, it } from "vitest";
import { friendVoteSchema, portraitsSchema } from "@/lib/validation";
import { purposePortraits } from "./portraits";

const ideas = ["Teacher", "Host", "Organizer"].map((title) => ({
  ikigai: `My ikigai is to be a **${title}**`,
  future: { title, thread: "private", why: "private", moment: "private" },
  Passion: 85, Mission: 70, Vocation: 62, Profession: 81, OverallCompatibility: 74,
}));

describe("friend invitations", () => {
  it("only projects the previewed fields, including for saved futures without qualities", () => {
    const qualities = ["Practical", "Kind", "Warm"];
    const portraits = purposePortraits([{ ...ideas[0], future: { ...ideas[0].future, qualities } }, ...ideas.slice(1)]);
    expect(portraitsSchema.parse(portraits)).toEqual(ideas.map(({ future }, i) => ({
      title: future.title, statement: `My ikigai is to be a ${future.title}`, qualities: i ? [] : qualities,
    })));
    expect(portraitsSchema.safeParse([{ ...portraits[0], why: "private" }, ...portraits.slice(1)]).success).toBe(false);
  });

  it("doesn't advertise an incomplete or legacy ballot and rejects duplicates", () => {
    expect(purposePortraits(ideas.slice(0, 2))).toEqual([]);
    expect(purposePortraits([{ ...ideas[0], future: undefined }, ...ideas.slice(1)])).toEqual([]);
    const portraits = purposePortraits(ideas);
    expect(portraitsSchema.safeParse([portraits[0], portraits[0], portraits[1]]).success).toBe(false);
  });

  it("requires a valid invitation, a browser marker and one of three choices", () => {
    const vote = { token: crypto.randomUUID(), voter: crypto.randomUUID(), choice: 2 };
    expect(friendVoteSchema.safeParse(vote).success).toBe(true);
    for (const invalid of [{ token: "owner" }, { voter: "" }, { choice: -1 }, { choice: 3 }, { choice: 1.5 }, { counts: [] }]) {
      expect(friendVoteSchema.safeParse({ ...vote, ...invalid }).success).toBe(false);
    }
  });
});

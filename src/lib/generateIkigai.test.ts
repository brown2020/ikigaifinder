import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEXT_MODEL, TEXT_PROVIDER_OPTIONS } from "@/constants/ai";
import type { IkigaiData } from "@/types";

type StreamResult = { updates: IkigaiData[][]; error?: Error };

const { requireAuth, getUser, streamText } = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  getUser: vi.fn(),
  streamText: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/firebase/firebaseAdmin", () => ({ adminAuth: { getUser } }));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth }));
vi.mock("@ai-sdk/openai", () => ({ openai: (id: string) => ({ id }) }));
vi.mock("@ai-sdk/rsc", () => ({
  createStreamableValue: () => {
    const updates: IkigaiData[][] = [];
    let settle: (result: StreamResult) => void = () => {};
    const finished = new Promise<StreamResult>((resolve) => {
      settle = resolve;
    });
    const stream = {
      update(value: IkigaiData[]) {
        updates.push(value.map((item) => ({ ...item })));
        return stream;
      },
      error(error: Error) {
        settle({ updates, error });
        return stream;
      },
      done() {
        settle({ updates });
        return stream;
      },
      get value() {
        return finished;
      },
    };
    return stream;
  },
}));
vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), streamText }));

const { generateIkigai } = await import("./generateIkigai");
const { getRateLimitStatus, rateLimitAI } = await import("./rateLimit");

function elementStreamOf(...elements: unknown[]) {
  return {
    elementStream: (async function* () {
      for (const element of elements) yield element;
    })(),
  };
}

const questions = [{ id: "passion", questions: [{ question: "What do you love?", answer: ["Teaching"] }] }];
const future = {
  thread: "You might enjoy seeing someone use what you taught them.",
  title: "The Workshop Teacher",
  qualities: ["Practical", "Patient", "Creative"],
  why: "A workshop gives you the hands-on teaching time you love.",
  moment: "You pass the tools to a student as they finish their first chair.",
};
const element = {
  ...future,
  statement: "my ikigai is to teach people to build useful things",
  passion: 80,
  mission: 70,
  vocation: 60,
  profession: 75,
  overall: 72,
};

describe("generateIkigai server action", () => {
  beforeEach(() => {
    requireAuth.mockReset();
    getUser.mockReset().mockResolvedValue({ emailVerified: true });
    streamText.mockReset();
  });

  it("refuses callers without a session and never calls the model", async () => {
    requireAuth.mockRejectedValue(new Error("Unauthorized"));
    await expect(generateIkigai(questions)).rejects.toThrow(/signed in/i);
    expect(getUser).not.toHaveBeenCalled();
    expect(streamText).not.toHaveBeenCalled();
  });

  it("checks live verification before spending quota for ideas or refinements, even with an old session", async () => {
    requireAuth.mockResolvedValue({ uid: "pending", email_verified: true });
    getUser.mockResolvedValue({ emailVerified: false });
    await expect(generateIkigai(questions)).rejects.toThrow("Verify your email to continue.");
    await expect(generateIkigai(questions, "", [], { statement: element.statement, note: "More teaching" }))
      .rejects.toThrow("Verify your email to continue.");
    expect(getUser).toHaveBeenCalledWith("pending");
    expect(getRateLimitStatus("ai:pending").resetIn).toBe(0);
    expect(streamText).not.toHaveBeenCalled();

    getUser.mockResolvedValue({ emailVerified: true });
    streamText.mockReturnValue(elementStreamOf(element));
    await generateIkigai(questions);
    expect(streamText).toHaveBeenCalledOnce();
  });

  it("stops a signed-in user who exceeds the AI rate limit before calling the model", async () => {
    requireAuth.mockResolvedValue({ uid: "busy-user" });
    while ((await rateLimitAI("busy-user")).success) {
      // exhaust this user's window
    }
    await expect(generateIkigai(questions)).rejects.toThrow(/try again in/i);
    expect(streamText).not.toHaveBeenCalled();
  });

  it("rejects malformed input before calling the model", async () => {
    requireAuth.mockResolvedValue({ uid: "careful-user" });
    await expect(generateIkigai([] as never)).rejects.toThrow(/couldn't be read/i);
    expect(streamText).not.toHaveBeenCalled();
  });

  it("streams a normalized statement and keeps the configured text model", async () => {
    requireAuth.mockResolvedValue({ uid: "happy-user" });
    streamText.mockReturnValue(elementStreamOf(element));

    const stream = await generateIkigai(questions, "keep it concrete");
    const result = await (stream as unknown as Promise<StreamResult>);

    expect(result.error).toBeUndefined();
    expect(result.updates.at(-1)).toEqual([
      {
        ikigai: "My ikigai is to teach people to build useful things",
        future,
        Passion: 80,
        Mission: 70,
        Vocation: 60,
        Profession: 75,
        OverallCompatibility: 72,
      },
    ]);
    expect(streamText).toHaveBeenCalledTimes(1);
    expect(streamText.mock.calls[0][0]).toMatchObject({
      model: { id: TEXT_MODEL },
      providerOptions: TEXT_PROVIDER_OPTIONS,
    });
  });

  it("streams at most three futures with one shared observation in a single call", async () => {
    requireAuth.mockResolvedValue({ uid: "futures-user" });
    const others = ["coach nurses", "lead nature walks", "teach music"].map((action) => ({
      ...element, thread: null, statement: `My ikigai is to ${action}`, title: action,
    }));
    streamText.mockReturnValue(elementStreamOf(element, ...others));
    const result = await generateIkigai(questions) as unknown as StreamResult;
    expect(streamText).toHaveBeenCalledTimes(1);
    expect(streamText.mock.calls[0][0].prompt).toContain("exactly 3");
    expect(result.updates.map((batch) => batch.length)).toEqual([1, 2, 3]);
    expect(result.updates.at(-1)?.map((item) => item.future?.title)).toEqual([future.title, "coach nurses", "lead nature walks"]);
    expect(result.updates.flat().every((item) => item.future?.thread === future.thread)).toBe(true);
  });

  it("ends a timed-out stream before the host cutoff without losing completed futures or restarting", async () => {
    requireAuth.mockResolvedValue({ uid: "slow-user" });
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    streamText.mockImplementation(({ abortSignal }) => ({
      elementStream: (async function* () {
        yield element;
        controller.abort();
        if (abortSignal.aborted) return;
        yield element;
      })(),
    }));
    try {
      const result = await generateIkigai(questions) as unknown as StreamResult;
      expect(timeout).toHaveBeenCalledWith(240_000);
      expect(streamText).toHaveBeenCalledOnce();
      expect(streamText.mock.calls[0][0].abortSignal).toBe(controller.signal);
      expect(result.updates).toHaveLength(1);
      expect(result.updates[0][0].future).toEqual(future);
      expect(result.error?.message).toMatch(/try again/i);
    } finally {
      timeout.mockRestore();
    }
  });

  it("refines one specific future with a one-off note and streams three alternatives in one call", async () => {
    requireAuth.mockResolvedValue({ uid: "refine-user" });
    const source = {
      statement: "My ikigai is to mentor corporate teams.",
      title: "The Team Mentor",
      why: "You enjoy teaching.",
      moment: "You help a team plan its first project.",
      note: "Keep mentoring, but focus on <young founders> instead.",
    };
    const variations = ["coach", "advise", "teach"].map((verb) => ({
      ...element, statement: `My ikigai is to ${verb} first-time founders.`,
    }));
    streamText.mockReturnValue(elementStreamOf(...variations));
    const result = await generateIkigai(questions, "old guidance", [source.statement], source) as unknown as StreamResult;
    expect(streamText).toHaveBeenCalledOnce();
    const { prompt } = streamText.mock.calls[0][0];
    expect(prompt).toContain(source.title);
    expect(prompt).toContain(source.statement);
    expect(prompt).toContain(source.moment);
    expect(prompt).toContain("Keep mentoring, but focus on young founders instead.");
    expect(prompt).not.toMatch(/old guidance|<young founders>/);
    expect(prompt).toContain("exactly 3");
    expect(result.updates.map((batch) => batch.length)).toEqual([1, 2, 3]);
    expect(JSON.stringify(result)).not.toContain("Keep mentoring");
  });

  it.each(["   ", "a".repeat(501)])("rejects an empty or oversized refinement before generation", async (note) => {
    requireAuth.mockResolvedValue({ uid: "invalid-note" });
    const source = { statement: element.statement, note };
    await expect(generateIkigai(questions, "", [], source)).rejects.toThrow(/couldn't be read/i);
    expect(streamText).not.toHaveBeenCalled();
  });

  it("tells the reader when the model returns no statements", async () => {
    requireAuth.mockResolvedValue({ uid: "empty-user" });
    streamText.mockReturnValue(elementStreamOf());
    const stream = await generateIkigai(questions);
    const result = await (stream as unknown as Promise<StreamResult>);
    expect(result.updates).toEqual([]);
    expect(result.error?.message).toMatch(/couldn't generate ideas/i);
  });
});

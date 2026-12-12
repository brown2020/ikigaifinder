import { expect, it, vi } from "vitest";
import { generateText } from "ai";
import { generateIkigaiReport } from "./generateReport";

vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => ({ uid: "report-user" }) }));
vi.mock("./rateLimit", () => ({ rateLimitAI: async () => ({ success: true }) }));
vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), generateText: vi.fn() }));

it("returns a retryable report error before the host cuts off the action", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  vi.mocked(generateText).mockImplementationOnce(async () => {
    controller.abort();
    throw controller.signal.reason;
  });
  try {
    const questions = [{ id: "passion", questions: [{ question: "What do you love?", answer: ["Teaching"] }] }];
    const result = await generateIkigaiReport(questions, "My ikigai is to teach people to build useful things.");
    expect(timeout).toHaveBeenCalledWith(240_000);
    expect(generateText).toHaveBeenCalledOnce();
    expect(vi.mocked(generateText).mock.calls[0][0].abortSignal).toBe(controller.signal);
    expect(result).toEqual({ error: "Writing your report timed out. Please try again." });
  } finally {
    timeout.mockRestore();
  }
});

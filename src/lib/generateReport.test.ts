import { expect, it, vi } from "vitest";
import { generateText } from "ai";
import { generateIkigaiReport } from "./generateReport";
import { rateLimitAI } from "./rateLimit";

const getUser = vi.hoisted(() => vi.fn().mockResolvedValue({ emailVerified: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/firebase/firebaseAdmin", () => ({ adminAuth: { getUser } }));
vi.mock("@/lib/auth/session-server", () => ({ requireAuth: async () => ({ uid: "report-user" }) }));
vi.mock("./rateLimit", () => ({ rateLimitAI: vi.fn(async () => ({ success: true })) }));
vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), generateText: vi.fn() }));

const questions = [{ id: "passion", questions: [{ question: "What do you love?", answer: ["Teaching"] }] }];
const statement = "My ikigai is to teach people to build useful things.";

it("checks the current account before consuming report quota or calling the model", async () => {
  vi.clearAllMocks();
  getUser.mockResolvedValueOnce({ emailVerified: false });
  expect(await generateIkigaiReport(questions, statement)).toEqual({ error: "Verify your email to continue." });
  expect(getUser).toHaveBeenCalledWith("report-user");
  expect(rateLimitAI).not.toHaveBeenCalled();
  expect(generateText).not.toHaveBeenCalled();
});

it("returns a retryable report error before the host cuts off the action", async () => {
  const controller = new AbortController();
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
  vi.mocked(generateText).mockImplementationOnce(async () => {
    controller.abort();
    throw controller.signal.reason;
  });
  try {
    const result = await generateIkigaiReport(questions, statement);
    expect(timeout).toHaveBeenCalledWith(240_000);
    expect(generateText).toHaveBeenCalledOnce();
    expect(vi.mocked(generateText).mock.calls[0][0].abortSignal).toBe(controller.signal);
    expect(result).toEqual({ error: "Writing your report timed out. Please try again." });
  } finally {
    timeout.mockRestore();
  }
});

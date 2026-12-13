import { z } from "zod";
import { EMAIL_BATCH_SIZE, EMAIL_MESSAGE_LIMIT, EMAIL_SUBJECT_LIMIT, INACTIVE_DAYS } from "@/constants/adminEmail";
import { displayStatement, IDEA_LIMIT, normalizeStatement, SHORTLIST_LIMIT } from "@/utils/ikigaiList";

export const adminEmailSchema = z.strictObject({
  uid: z.string().min(1).max(128),
  expectedEmail: z.email().max(254),
  subject: z.string().max(EMAIL_SUBJECT_LIMIT).regex(/^[^\p{Cc}\u2028\u2029]+$/u).trim().min(1),
  message: z.string().max(EMAIL_MESSAGE_LIMIT).trim().min(1),
});

export const verificationAddressSchema = adminEmailSchema.shape.expectedEmail.refine(
  (email) => !/\.(invalid|test|example|localhost|local)$/i.test(email)
);

const audienceStatus = z.enum(["any", "yes", "no"]);
export const audienceSchema = z.strictObject({
  kind: z.enum(["notice", "reminder"]),
  inactive: z.enum(INACTIVE_DAYS),
  purpose: audienceStatus,
  moonshot: audienceStatus,
  image: audienceStatus,
  card: audienceStatus,
  published: audienceStatus,
});
export const groupEmailSchema = adminEmailSchema.pick({ subject: true, message: true }).extend({
  audience: audienceSchema,
  recipients: z.array(adminEmailSchema.pick({ uid: true, expectedEmail: true })).min(1).max(EMAIL_BATCH_SIZE),
});
export type EmailAudience = z.infer<typeof audienceSchema>;
export type GroupEmail = z.infer<typeof groupEmailSchema>;

export const cardArtworkSchema = z.enum(["saved", "forest", "history", "restored"]);
export const cardRecoverySchema = z.strictObject({
  statement: z.string().max(2000).transform(displayStatement).pipe(z.string().min(1)),
  artwork: cardArtworkSchema,
  historyId: z.string().regex(/^[\w-]{1,128}$/).optional(),
}).refine(({ artwork, historyId }) => (artwork === "history") === Boolean(historyId));

export const portraitsSchema = z.array(z.strictObject({
  title: z.string().trim().min(1).max(60),
  statement: z.string().trim().min(10).max(400),
  qualities: z.array(z.string().trim().min(1).max(24)).max(3),
})).length(3).refine((items) => new Set(items.map((item) => normalizeStatement(item.statement))).size === 3);

export const pollCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }),
  z.object({ action: z.literal("create"), portraits: portraitsSchema }),
  z.object({ action: z.literal("end"), token: z.uuidv4() }),
]);

export const friendVoteSchema = z.strictObject({
  token: z.uuidv4(),
  voter: z.uuidv4(),
  choice: z.number().int().min(0).max(2),
});

// ============================================================================
// Base Schemas
// ============================================================================

/**
 * Schema for a single question answer
 */
export const questionAnswerSchema = z.object({
  question: z.string().min(1, "Question is required").max(500),
  answer: z.array(z.string().max(2000)).max(10, "Maximum 10 answers allowed"),
});

/**
 * Schema for a question section
 */
export const questionSectionSchema = z.object({
  id: z.string().min(1, "Section ID is required"),
  questions: z.array(questionAnswerSchema).min(1).max(20),
});

// ============================================================================
// API Request Schemas
// ============================================================================

const futureRefinementSchema = z.strictObject({
  statement: z.string().trim().min(1).max(1000),
  title: z.string().max(60).optional(),
  why: z.string().max(240).optional(),
  moment: z.string().max(260).optional(),
  note: z.string().trim().min(1).max(500),
});

export const generateIkigaiSchema = z.object({
  questions: z.array(questionSectionSchema).min(1).max(10),
  customPrompt: z.string().max(1000).optional().default(""),
  existing: z.array(z.string().max(1000)).max(60).optional().default([]),
  refinement: futureRefinementSchema.optional(),
});

/**
 * Schema for the personal report request
 */
export const generateReportSchema = z.object({
  questions: z.array(questionSectionSchema).min(1).max(10),
  statement: z.string().min(10).max(1000),
});

const stepAttemptSchema = z.strictObject({
  stepIndex: z.int().min(0).max(2),
  detail: z.string().trim().min(1).max(240),
  feeling: z.enum(["Energized", "Curious", "Neutral", "Drained"]).nullable(),
});

export const nextStepSaveSchema = z.strictObject({
  statement: z.string().min(1).max(1000),
  revision: z.int().nonnegative(),
  attempt: stepAttemptSchema,
});

const stepSchema = z.object({ title: z.string().max(80), detail: z.string().max(240) });
export const reportStepsSchema = z.array(stepSchema).max(3);
export const savedExperimentSchema = z.object({
  statement: z.string(),
  startedAt: z.string(),
  revision: z.int().nonnegative().optional(),
  steps: z.array(stepSchema.extend({ done: z.boolean() })).max(3),
  attempts: z.array(stepAttemptSchema).max(20).optional(),
});

/**
 * Schema for image generation request
 */
export const generateImageSchema = z.object({
  prompt: z
    .string()
    .min(10, "Prompt must be at least 10 characters")
    .max(1000, "Prompt must be less than 1000 characters"),
  uid: z.string().min(1, "User ID is required"),
});

/**
 * Schema for image prompt data
 */
export const imagePromptDataSchema = z.object({
  style: z.string().optional(),
  artStyle: z.string().optional(),
  mood: z.string().optional(),
  colors: z.array(z.string()).optional(),
  elements: z.array(z.string()).optional(),
});

// ============================================================================
// User Data Schemas
// ============================================================================

/**
 * Schema for ikigai data (from AI response)
 */
export const ikigaiDataSchema = z.object({
  ikigai: z.string().min(1).max(1000),
  Passion: z.number().min(0).max(100),
  Profession: z.number().min(0).max(100),
  Vocation: z.number().min(0).max(100),
  Mission: z.number().min(0).max(100),
  OverallCompatibility: z.number().min(0).max(100),
});

/**
 * Schema for survey question step
 */
export const questionStepSchema = z.object({
  id: z.string(),
  title: z.string().optional(),
  description: z.string().optional(),
  button: z.string().optional(),
  questions: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      type: z.enum(["text", "textarea", "select-tags", "select"]),
      validation: z
        .object({
          required: z.union([z.boolean(), z.string()]).optional(),
          maxLength: z.number().optional(),
          message: z.string().optional(),
        })
        .optional(),
      placeholder: z.string().optional(),
      answer: z.array(z.string()).optional().default([]),
      options: z.array(z.string()).optional(),
      multiple: z.boolean().optional(),
    })
  ),
});

// Older options may predate the scores, role or qualities.
const storedIdea = ikigaiDataSchema.partial().required({ ikigai: true }).extend({
  future: z.object({
    thread: z.string().max(360),
    title: z.string().max(60),
    qualities: z.array(z.string().max(24)).max(3).optional(),
    why: z.string().max(240),
    moment: z.string().max(260),
  }).optional(),
});

const circle = z.enum(["love", "skill", "world", "paid"]);
const storedReport = z.object({
  statement: z.string().min(1).max(1000),
  summary: z.string().max(800),
  circles: z.array(z.object({ circle, insight: z.string().max(400), evidence: z.string().max(200) })).max(4),
  growthEdge: z.object({ circle, advice: z.string().max(400) }),
  firstSteps: reportStepsSchema,
  paths: z.array(z.object({ title: z.string().max(80), why: z.string().max(240) })).max(5),
  keywords: z.record(circle, z.array(z.string().max(18)).max(3)),
});

/** Only owner-editable fields. Sharing, experiments and timestamps have separate writers. */
export const journeyPatchSchema = z.strictObject({
  answers: z.array(z.object({
    id: z.string().max(100),
    questions: z.array(z.object({
      id: z.string().max(100),
      answer: z.array(z.string().max(2000)).max(10),
    })).max(20),
  })).max(8),
  ikigaiOptions: z.array(storedIdea).max(IDEA_LIMIT),
  ikigaiSelected: storedIdea.nullable(),
  ikigaiSelectedAt: z.string().max(40).nullable(),
  ikigaiHistory: z.array(storedIdea.extend({
    chosenAt: z.string().max(40).nullable(),
    replacedAt: z.string().max(40),
  })).max(40),
  ikigaiShortlist: z.array(storedIdea).max(SHORTLIST_LIMIT),
  ikigaiGuidance: z.string().max(2000),
  ikigaiImage: z.string().max(4096),
  ikigaiCoverImage: z.string().max(4096),
  ikigaiCardName: z.string().max(200),
  ikigaiCardStatement: z.string().max(2000),
  ikigaiReport: storedReport.nullable(),
}).partial().refine((patch) => Object.keys(patch).length > 0);

// ============================================================================
// Validation Helpers
// ============================================================================

/**
 * Sanitize user input to prevent XSS and injection attacks
 */
export function sanitizeInput(input: string): string {
  return input
    .trim()
    .replace(/[<>]/g, "") // Remove potential HTML tags
    .slice(0, 10000); // Limit length
}

// ============================================================================
// Type Exports
// ============================================================================

export type GenerateIkigaiInput = z.infer<typeof generateIkigaiSchema>;
export type AdminEmailInput = z.infer<typeof adminEmailSchema>;
export type FutureRefinement = z.infer<typeof futureRefinementSchema>;
export type NextStepSaveInput = z.infer<typeof nextStepSaveSchema>;
export type GenerateImageInput = z.infer<typeof generateImageSchema>;
export type IkigaiDataInput = z.infer<typeof ikigaiDataSchema>;
export type QuestionStepInput = z.infer<typeof questionStepSchema>;


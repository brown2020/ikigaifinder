/**
 * Centralized type definitions for the Ikigai Finder application
 */

import type { Timestamp } from "firebase/firestore";
import type { FieldValues } from "react-hook-form";
import type { CircleId } from "@/constants/ikigai";

// ============================================================================
// Question & Survey Types
// ============================================================================

export interface QuestionValidation {
  required: boolean | string;
  maxLength?: number;
  message: string;
}

export interface QuestionStepper {
  id: keyof FieldValues;
  label: string;
  type: "text" | "textarea" | "select" | "select-tags";
  options?: string[];
  multiple?: boolean;
  placeholder?: string;
  answer?: string[];
  validation: QuestionValidation;
  /** Reflective nudges shown when someone is stuck. */
  hints?: string[];
}

export interface QuestionStep {
  id: string;
  title: string;
  description: string;
  button?: string;
  questions: QuestionStepper[];
}

export interface SurveyAnswer {
  id: string;
  type:
    | "multiple-choice"
    | "text-area"
    | "textarea-fixed"
    | "statement"
    | "input"
    | "multiselect"
    | "multiselect-wrap"
    | "form";
  question: string;
  options: string[];
  answer: string[];
}

// ============================================================================
// Ikigai Types
// ============================================================================

export interface IkigaiScores {
  Passion: number;
  Profession: number;
  Vocation: number;
  Mission: number;
  OverallCompatibility: number;
}

export interface IkigaiData extends IkigaiScores {
  ikigai: string;
  /** Older saved statements predate the guided futures view. */
  future?: {
    thread: string;
    title: string;
    qualities?: string[];
    why: string;
    moment: string;
  };
}

/** The complete allowlist of information a friend sees for one future. */
export interface PurposePortrait {
  title: string;
  statement: string;
  qualities: string[];
}

export interface FriendPoll {
  token: string;
  portraits: PurposePortrait[];
  counts: number[];
}

/** A personal read-out of one statement, written from the person's answers. */
export interface IkigaiReport {
  /** The statement this report explains; a new selection needs a new report. */
  statement: string;
  summary: string;
  circles: { circle: CircleId; insight: string; evidence: string }[];
  growthEdge: { circle: CircleId; advice: string };
  firstSteps: { title: string; detail: string }[];
  paths: { title: string; why: string }[];
  /** Two or three short words per circle for the personal diagram. */
  keywords: Record<CircleId, string[]>;
}

/** Private steps and reflections for one chosen statement. */
export interface IkigaiExperiment {
  statement: string;
  startedAt: string;
  /** Absent on older saves. Prevents a stale tab from replacing a newer commitment. */
  revision?: number;
  steps: { title: string; detail: string; done: boolean }[];
  /** Older experiments only have steps. A null feeling marks the current commitment. */
  attempts?: {
    stepIndex: number;
    detail: string;
    feeling: "Energized" | "Curious" | "Neutral" | "Drained" | null;
  }[];
}

export type NextStepSaveError = "session" | "changed" | "invalid" | "unavailable";

/** A statement the person chose earlier and later replaced. Dates are ISO strings. */
export interface IkigaiHistoryEntry extends IkigaiData {
  chosenAt: string | null;
  replacedAt: string;
}

export interface Ikigai {
  id: string;
  answers: QuestionStep[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  ikigaiOptions: IkigaiData[];
  ikigaiSelected: IkigaiData | null;
  /** ISO date the current statement was chosen. */
  ikigaiSelectedAt?: string | null;
  ikigaiHistory?: IkigaiHistoryEntry[];
  /** Statements the person starred to compare; kept when new answers clear the options. */
  ikigaiShortlist?: IkigaiData[];
  ikigaiGuidance: string;
  ikigaiImage: string;
  ikigaiCoverImage: string;
  /** Name shown on the card, reused for the extra download sizes. */
  ikigaiCardName?: string;
  /** The statement baked into the cover image; differs from ikigaiSelected once the person picks another. */
  ikigaiCardStatement?: string;
  ikigaiReport?: IkigaiReport | null;
  ikigaiExperiment?: IkigaiExperiment | null;
  /** Written only by the server sharing route. */
  ikigaiSharableUrl?: boolean;
}

export type IkigaiUpdate = Partial<Omit<Ikigai, "id" | "createdAt" | "updatedAt" | "ikigaiSharableUrl" | "ikigaiExperiment">>;

// ============================================================================
// User & Profile Types
// ============================================================================

export interface UserProfile {
  email: string;
  contactEmail: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
  firstName?: string;
  lastName?: string;
  headerUrl?: string;
  organization?: string;
  title?: string;
  bio?: string;
  interests?: string;
  location?: string;
  country?: string;
  identifyWith?: string[];
  website?: string;
  linkedin?: string;
  purposeId?: string;
  moonshotId?: string;
  answers: SurveyAnswer[];
}

// ============================================================================
// Image Generation Types
// ============================================================================

export interface ImagePromptData {
  style?: string;
  mindset?: string;
  grandChallenge?: string;
  exponentialTechnology?: string;
  freestyle?: string;
  downloadUrl?: string;
  prompt?: string;
  timestamp?: Timestamp;
  id?: string;
}

/** Server-read subset of the ikigai document for the dashboard and share page. */
export interface IkigaiSummary {
  coverImage: string | null;
  sharable: boolean;
  statement: string | null;
  /** Personal map words, present only when the report matches the statement. */
  keywords: IkigaiReport["keywords"] | null;
}

export interface GalleryCard {
  uid: string;
  name: string;
  statement: string;
  image: string;
  version: string;
}

export type GalleryFilter = "published" | "candidates" | "featured" | "unpublished" | "all";
export type CardFormat = "current" | "legacy";

export interface CardRenderInput {
  uid: string;
  revision: string;
  statement: string;
  needsTranscription?: boolean;
  name: string;
  savedAt: number;
  published: boolean;
  isCurrent: boolean;
}

export type CardArtwork = "saved" | "forest" | "history" | "restored";

export interface CardRecovery {
  statement: string;
  artwork: CardArtwork;
  historyId?: string;
}

export interface AdminGalleryCard extends GalleryCard, CardRenderInput {
  owner: string;
  email: string;
  featured: boolean;
  issues: string[];
}

export interface AdminUser {
  uid: string;
  name: string;
  email: string;
  emailVerified: boolean;
  state: "Active" | "Disabled" | "Auth account missing";
  signup: number | null;
  login: number | null;
  statementSaved: boolean;
  imageSaved: boolean;
  cardFormat: CardFormat | null;
  published: boolean;
}

export interface AdminUserDetail extends AdminUser {
  providers: string[];
  title: string;
  organization: string;
  location: string;
  contactEmail: string;
  statement: string;
  preview: string | null;
}

export interface AdminUserPage {
  users: (AdminUser & { signInEmail: string | null })[];
  total: number;
  matching: number;
  verification: { verified: number; unverified: number };
  next: string | null;
  synced: number;
  stale: boolean;
}

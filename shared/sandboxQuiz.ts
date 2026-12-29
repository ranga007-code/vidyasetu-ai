import { z } from "zod";
import type { OptionId } from "./contracts.js";

const TAMIL_RE = /[\u0B80-\u0BFF]/;
const HINDI_RE = /[\u0900-\u097F]/;

const LocalizedProseSchema = z.object({
  en: z.string().min(4).max(1200),
  ta: z.string().min(4).max(1200).refine((s) => TAMIL_RE.test(s), "Tamil prose must use Tamil script."),
  hi: z.string().min(4).max(1200).refine((s) => HINDI_RE.test(s), "Hindi prose must use Devanagari script."),
});

const LocalizedOptionLabelSchema = z.object({
  en: z.string().min(1).max(200),
  ta: z.string().min(1).max(200),
  hi: z.string().min(1).max(200),
});

const McqItemSchema = z.object({
  stem: LocalizedProseSchema,
  options: z
    .array(
      z.object({
        optionId: z.enum(["A", "B", "C", "D"]),
        label: LocalizedOptionLabelSchema,
      })
    )
    .length(4)
    .refine(
      (opts) => new Set(opts.map((o) => o.optionId)).size === 4,
      "Options must contain canonical IDs A, B, C, and D."
    ),
  correctOptionId: z.enum(["A", "B", "C", "D"]),
  correction: LocalizedProseSchema,
});

export const GroundedQuizOutputSchema = z.object({
  sufficientContent: z.boolean(),
  detectedTopic: z.string().min(2).max(140),
  lessonSummary: LocalizedProseSchema,
  supportingExcerpt: z.string().min(1).max(450),
  uncertaintyFlags: z.array(z.string().min(1).max(240)).max(6),
  question: McqItemSchema,
  followupQuestion: McqItemSchema,
});

export type GroundedQuizOutput = z.infer<typeof GroundedQuizOutputSchema>;

/** Public representation stripped of answer keys & corrections until explicit submission. */
export interface PublicSandboxMcq {
  stem: { en: string; ta: string; hi: string };
  options: Array<{ optionId: OptionId; label: { en: string; ta: string; hi: string } }>;
}

export interface PublicSandboxQuizPayload {
  quizId: string;
  detectedTopic: string;
  lessonSummary: { en: string; ta: string; hi: string };
  supportingExcerpt: string;
  uncertaintyFlags: string[];
  transcriptLang: "ta" | "hi" | "en";
  incompleteTranscript: boolean;
  measuredMs: number;
  model: string;
  question: PublicSandboxMcq;
}

export interface SandboxQuizSubmitResponse {
  phase: "initial" | "followup";
  selectedOptionId: OptionId;
  correctOptionId: OptionId;
  isCorrect: boolean;
  correction: { en: string; ta: string; hi: string };
  followupQuestion?: PublicSandboxMcq;
}

export const GenerateQuizRequestSchema = z
  .object({
    quizToken: z.string().min(12).max(200),
  })
  .strict();

export const SubmitQuizRequestSchema = z
  .object({
    quizToken: z.string().min(12).max(200),
    phase: z.enum(["initial", "followup"]),
    selectedOptionId: z.enum(["A", "B", "C", "D"]),
  })
  .strict();

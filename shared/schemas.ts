import { z } from "zod";

export const LanguageCodeSchema = z.enum(["ta", "hi", "en"]);
export const OptionIdSchema = z.enum(["A", "B", "C", "D"]);
export const ApprovalStatusSchema = z.enum(["DRAFT", "APPROVED", "PUBLISHED"]);
export const AssessmentPhaseSchema = z.enum(["initial", "followup"]);

/**
 * Prose-only script checks (DEC-004):
 * - Applied strictly to natural-language prose fields (stem, explanation, correction, summary).
 * - NEVER applied to numeric, formula, abbreviation, or SI-unit MCQ option labels (e.g., "2 A", "3 A", "V = I * R").
 */
export const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;
export const DEVANAGARI_SCRIPT_RE = /[\u0900-\u097F]/;

export const LocalizedProseSchema = z.object({
  en: z.string().trim().min(1),
  ta: z.string().trim().min(1).regex(TAMIL_SCRIPT_RE, "Tamil prose must contain Tamil script"),
  hi: z.string().trim().min(1).regex(DEVANAGARI_SCRIPT_RE, "Hindi prose must contain Devanagari script"),
});

/** Allows numeric, formula, unit, and symbol-only MCQ options across languages. */
export const LocalizedOptionLabelSchema = z.object({
  en: z.string().trim().min(1),
  ta: z.string().trim().min(1),
  hi: z.string().trim().min(1),
});

export const CreateClassroomSchema = z.object({
  title: z.string().trim().min(3).max(120),
  subject: z.string().trim().min(2).max(80).default("General / Vocational"),
});

export const CreateInviteSchema = z.object({
  expiresInMinutes: z.number().int().min(5).max(180).default(60),
  maxUses: z.number().int().min(1).max(25).default(25),
});

export const JoinClassroomSchema = z.object({
  inviteToken: z.string().trim().min(12).max(128),
  displayName: z.string().trim().min(1).max(60),
  preferredLang: LanguageCodeSchema.default("en"),
  captionsOnly: z.boolean().default(false),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "Participant consent is required before joining." }),
  }),
});

export const UpdatePointerSchema = z.object({
  materialId: z.string().trim().min(1).max(80).nullable(),
  pageNumber: z.number().int().min(1).max(15).default(1),
});

export const UpdatePreferenceSchema = z.object({
  preferredLang: LanguageCodeSchema,
  captionsOnly: z.boolean(),
});

export const ApprovalTransitionSchema = z.object({
  status: z.enum(["APPROVED", "PUBLISHED"]),
  /** Optional teacher edit before approving/publishing. */
  editedText: z
    .object({
      en: z.string().trim().min(1),
      ta: z.string().trim().min(1),
      hi: z.string().trim().min(1),
    })
    .optional(),
});

export const TypedNoteMaterialSchema = z.object({
  title: z.string().trim().min(2).max(120),
  content: z.string().trim().min(10).max(20_000),
  selectedPages: z.array(z.number().int().min(1).max(15)).max(2).optional(),
});

export const SubmitAnswerSchema = z.object({
  questionId: z.string().trim().min(1).max(80),
  selectedOptionId: OptionIdSchema,
});

export const GenerateAssessmentSchema = z.object({
  materialId: z.string().trim().min(1).max(80),
  phase: AssessmentPhaseSchema,
  conceptTag: z.string().trim().min(2).max(80).optional(),
  priorAssessmentId: z.string().trim().min(1).max(80).optional(),
  priorQuestionId: z.string().trim().min(1).max(80).optional(),
  priorStemEn: z.string().trim().max(500).optional(),
  observedMisconception: z.string().trim().max(500).optional(),
});

/** Hydrogen structured output schema for material understanding + trilingual explanation. */
export const HydrogenMaterialOutputSchema = z.object({
  pageReference: z.string().trim().min(1).max(60),
  conceptTag: z.string().trim().min(2).max(80),
  extractedConcepts: z.array(z.string().trim().min(1)).min(1).max(8),
  sourceEvidence: z.string().trim().min(1).max(600),
  explanation: LocalizedProseSchema,
  uncertaintyFlags: z.array(z.string().trim().min(1)).max(6).default([]),
});

/** Hydrogen structured output schema for canonical MCQ assessment generation. */
export const HydrogenAssessmentOutputSchema = z
  .object({
    conceptTag: z.string().trim().min(2).max(80),
    questionId: z.string().trim().min(2).max(80),
    stem: LocalizedProseSchema,
    options: z
      .array(
        z.object({
          optionId: OptionIdSchema,
          label: LocalizedOptionLabelSchema,
        })
      )
      .length(4),
    correctOptionId: OptionIdSchema,
    rationale: LocalizedProseSchema,
    potentialMisconceptions: z.object({
      A: z.string().trim().min(1),
      B: z.string().trim().min(1),
      C: z.string().trim().min(1),
      D: z.string().trim().min(1),
    }),
  })
  .superRefine((val, ctx) => {
    const ids = new Set(val.options.map((o) => o.optionId));
    if (ids.size !== 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Options must contain unique canonical IDs A, B, C, and D.",
      });
    }
  });

/** Hydrogen structured output schema for observed misconception corrective draft. */
export const HydrogenCorrectionOutputSchema = z.object({
  misconceptionSummary: z.string().trim().min(5).max(400),
  sourceEvidence: z.string().trim().min(1).max(600),
  explanation: LocalizedProseSchema,
  uncertaintyFlags: z.array(z.string().trim().min(1)).max(6).default([]),
});

/** Compute simple token Jaccard overlap to guard against repeating Q1 in Q2. */
export function computeStemOverlap(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersect = 0;
  for (const w of setA) {
    if (setB.has(w)) intersect++;
  }
  const union = setA.size + setB.size - intersect;
  return union === 0 ? 0 : intersect / union;
}

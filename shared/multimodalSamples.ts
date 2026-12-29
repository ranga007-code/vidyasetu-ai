import { z } from "zod";
import type { OptionId } from "./contracts.js";

export const MULTIMODAL_SAMPLE_IDS = [
  "typed-ohms-law",
  "pdf-ohms-law",
  "handwritten-physics",
  "whiteboard-circuit",
] as const;

export type MultimodalSampleId = (typeof MULTIMODAL_SAMPLE_IDS)[number];

export interface MultimodalSampleMeta {
  sampleId: MultimodalSampleId;
  kind: "text" | "pdf" | "image";
  title: string;
  subtitle: string;
  syntheticBadge: string;
  previewUrl?: string;
  textContent?: string;
  mimeType: string;
}

export const MULTIMODAL_SAMPLES: MultimodalSampleMeta[] = [
  {
    sampleId: "typed-ohms-law",
    kind: "text",
    title: "Typed Lesson Notes",
    subtitle: "Ohm's Law core principles & worked example",
    syntheticBadge: "Original educational text",
    mimeType: "text/plain",
    textContent: [
      "Ohm's Law — Electrical Basics",
      "Voltage (V) is electrical potential difference measured in volts (V).",
      "Current (I) is the flow of electric charge measured in amperes (A).",
      "Resistance (R) is the opposition to electric current measured in ohms (Ω).",
      "Formula: V = I × R  (equivalently I = V / R and R = V / I).",
      "Worked example: If V = 12 V and R = 4 Ω, then I = 12 / 4 = 3 A.",
      "Common mistake: Multiplying V × R (48 A) instead of dividing V / R (3 A).",
      "Safety note: Always disconnect power before measuring resistance with a multimeter.",
    ].join("\n"),
  },
  {
    sampleId: "pdf-ohms-law",
    kind: "pdf",
    title: "Sample PDF Textbook",
    subtitle: "Single-page synthetic textbook sheet (ohms-law.pdf)",
    syntheticBadge: "Synthetic PDF fixture",
    previewUrl: "/samples/ohms-law.pdf",
    mimeType: "application/pdf",
  },
  {
    sampleId: "handwritten-physics",
    kind: "image",
    title: "Handwritten Physics Notes",
    subtitle: "Notebook-style worked example (synthetic handwriting)",
    syntheticBadge: "Synthetic handwriting fixture",
    previewUrl: "/samples/ohms-law-handwriting-style.png",
    mimeType: "image/png",
  },
  {
    sampleId: "whiteboard-circuit",
    kind: "image",
    title: "Whiteboard Circuit Diagram",
    subtitle: "12 V battery, 4 Ω resistor & 3 A ammeter schematic",
    syntheticBadge: "Synthetic diagram fixture",
    previewUrl: "/samples/ohms-law-whiteboard.png",
    mimeType: "image/png",
  },
];

export const MULTIMODAL_SAMPLE_MAP: Record<MultimodalSampleId, MultimodalSampleMeta> =
  Object.fromEntries(MULTIMODAL_SAMPLES.map((s) => [s.sampleId, s])) as Record<
    MultimodalSampleId,
    MultimodalSampleMeta
  >;

const TAMIL_RE = /[\u0B80-\u0BFF]/;
const HINDI_RE = /[\u0900-\u097F]/;

const LocalizedProseStrictSchema = z.object({
  en: z.string().min(4).max(1500),
  ta: z.string().min(4).max(1500).refine((s) => TAMIL_RE.test(s), "Tamil text must use Tamil script."),
  hi: z.string().min(4).max(1500).refine((s) => HINDI_RE.test(s), "Hindi text must use Devanagari script."),
});

/** Allows concise numeric/formula labels across languages (e.g. "3 A", "12 V"). */
const LocalizedOptionLabelSchema = z.object({
  en: z.string().min(1).max(200),
  ta: z.string().min(1).max(200),
  hi: z.string().min(1).max(200),
});

export const MultimodalHydrogenOutputSchema = z.object({
  pageReference: z.string().min(1).max(160),
  conceptTag: z.string().min(2).max(80),
  extractedConcepts: z.array(z.string().min(1).max(200)).min(1).max(6),
  formulaSummary: z.string().min(1).max(240),
  numericVerification: z.array(z.string().min(1).max(240)).min(1).max(6),
  sourceEvidence: z.string().min(1).max(400),
  explanation: LocalizedProseStrictSchema,
  uncertaintyFlags: z.array(z.string().min(1).max(240)).max(6),
  question: z.object({
    stem: LocalizedProseStrictSchema,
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
    correction: LocalizedProseStrictSchema,
  }),
});

export type MultimodalHydrogenOutput = z.infer<typeof MultimodalHydrogenOutputSchema>;

export interface MultimodalExplorerResult extends MultimodalHydrogenOutput {
  sampleId: MultimodalSampleId;
  model: string;
  mode: "recorded" | "live";
  measuredMs: number | null;
  generatedAt: string;
}

export const AnalyzeSampleRequestSchema = z
  .object({
    sampleId: z.enum(MULTIMODAL_SAMPLE_IDS),
  })
  .strict();

export function optionLabel(
  options: MultimodalExplorerResult["question"]["options"],
  id: OptionId,
  lang: "en" | "ta" | "hi"
): string {
  return options.find((o) => o.optionId === id)?.label[lang] ?? "";
}

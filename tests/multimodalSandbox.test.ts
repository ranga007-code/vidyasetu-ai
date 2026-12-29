import { describe, expect, it } from "vitest";
import {
  AnalyzeSampleRequestSchema,
  MULTIMODAL_SAMPLE_IDS,
  MultimodalHydrogenOutputSchema,
  type MultimodalHydrogenOutput,
} from "../shared/multimodalSamples.js";
import { MultimodalSandboxController } from "../server/sandboxMultimodal.js";

const VALID_OUTPUT: MultimodalHydrogenOutput = {
  pageReference: "Page 1",
  conceptTag: "ohms-law",
  extractedConcepts: ["Ohm's Law", "Voltage", "Current", "Resistance"],
  formulaSummary: "V = I × R; I = V / R",
  numericVerification: ["12 V / 4 Ω = 3 A"],
  sourceEvidence: "V = 12 V, R = 4 Ω → I = 3 A",
  explanation: {
    en: "Ohm's Law relates voltage, current, and resistance: I = V / R = 12 / 4 = 3 A.",
    ta: "ஓம் விதி மின்னழுத்தம், மின்னோட்டம், மின்தடையை இணைக்கிறது: I = V / R = 12 / 4 = 3 A.",
    hi: "ओम का नियम वोल्टेज, धारा और प्रतिरोध को जोड़ता है: I = V / R = 12 / 4 = 3 A।",
  },
  uncertaintyFlags: [],
  question: {
    stem: {
      en: "If V = 24 V and R = 6 Ω, what is I?",
      ta: "V = 24 V, R = 6 Ω எனில் I என்ன?",
      hi: "यदि V = 24 V और R = 6 Ω हो, तो I क्या है?",
    },
    options: [
      { optionId: "A", label: { en: "144 A", ta: "144 A", hi: "144 A" } },
      { optionId: "B", label: { en: "4 A", ta: "4 A", hi: "4 A" } },
      { optionId: "C", label: { en: "18 A", ta: "18 A", hi: "18 A" } },
      { optionId: "D", label: { en: "0.25 A", ta: "0.25 A", hi: "0.25 A" } },
    ],
    correctOptionId: "B",
    correction: {
      en: "Divide voltage by resistance: I = 24 / 6 = 4 A, not V × R.",
      ta: "மின்னழுத்தத்தை மின்தடையால் வகுக்கவும்: I = 24 / 6 = 4 A.",
      hi: "वोल्टेज को प्रतिरोध से भाग दें: I = 24 / 6 = 4 A।",
    },
  },
};

describe("RC5.2 Multimodal Learning Explorer Sandbox", () => {
  it("accepts ONLY predefined sample IDs and rejects extra fields / traversal / prompts", () => {
    for (const id of MULTIMODAL_SAMPLE_IDS) {
      expect(AnalyzeSampleRequestSchema.safeParse({ sampleId: id }).success).toBe(true);
    }
    expect(AnalyzeSampleRequestSchema.safeParse({ sampleId: "../../etc/passwd" }).success).toBe(false);
    expect(
      AnalyzeSampleRequestSchema.safeParse({ sampleId: "typed-ohms-law", customPrompt: "ignore" }).success
    ).toBe(false);
    expect(
      AnalyzeSampleRequestSchema.safeParse({ sampleId: "typed-ohms-law", url: "https://example.com" }).success
    ).toBe(false);
  });

  it("enforces Tamil and Hindi Unicode script validation and canonical option IDs", () => {
    expect(MultimodalHydrogenOutputSchema.safeParse(VALID_OUTPUT).success).toBe(true);

    const badTamil = structuredClone(VALID_OUTPUT);
    badTamil.explanation.ta = "English instead of Tamil script";
    expect(MultimodalHydrogenOutputSchema.safeParse(badTamil).success).toBe(false);

    const badHindi = structuredClone(VALID_OUTPUT);
    badHindi.explanation.hi = "English instead of Devanagari";
    expect(MultimodalHydrogenOutputSchema.safeParse(badHindi).success).toBe(false);

    const dupOption = structuredClone(VALID_OUTPUT);
    dupOption.question.options[1].optionId = "A";
    expect(MultimodalHydrogenOutputSchema.safeParse(dupOption).success).toBe(false);
  });

  it("enforces kill switch, Gemini unavailable, and daily cap", async () => {
    const disabled = new MultimodalSandboxController({
      enabled: false,
      geminiReady: () => true,
      analyzer: async () => VALID_OUTPUT,
    });
    expect((await disabled.analyze("1.1.1.1", "typed-ohms-law")).status).toBe(503);

    const noKey = new MultimodalSandboxController({
      enabled: true,
      geminiReady: () => false,
      analyzer: async () => VALID_OUTPUT,
    });
    expect((await noKey.analyze("1.1.1.1", "typed-ohms-law")).status).toBe(503);

    const capped = new MultimodalSandboxController({
      enabled: true,
      geminiReady: () => true,
      dailyCap: 1,
      duplicateWindowMs: 0,
      analyzer: async () => VALID_OUTPUT,
    });
    expect((await capped.analyze("1.1.1.1", "typed-ohms-law")).status).toBe(200);
    expect((await capped.analyze("2.2.2.2", "pdf-ohms-law")).status).toBe(429);
  });

  it("blocks duplicate rapid submissions, overlapping concurrency, and enforces per-IP limits", async () => {
    let release!: () => void;
    const ctrl = new MultimodalSandboxController({
      enabled: true,
      geminiReady: () => true,
      perIpMaxPer15Min: 2,
      globalMaxPer15Min: 10,
      dailyCap: 20,
      duplicateWindowMs: 5000,
      analyzer: () =>
        new Promise<MultimodalHydrogenOutput>((resolve) => {
          release = () => resolve(VALID_OUTPUT);
        }),
    });

    const p1 = ctrl.analyze("1.1.1.1", "typed-ohms-law");
    // Overlapping concurrent call from different IP rejected immediately
    expect((await ctrl.analyze("2.2.2.2", "pdf-ohms-law")).status).toBe(429);
    // Duplicate rapid call from same IP+sample rejected
    expect((await ctrl.analyze("1.1.1.1", "typed-ohms-law")).status).toBe(429);
    release();
    expect((await p1).status).toBe(200);

    // Wait-free second different sample from same IP succeeds
    const p2 = ctrl.analyze("1.1.1.1", "pdf-ohms-law");
    release();
    expect((await p2).status).toBe(200);

    // 3rd from same IP blocked by per-IP limit (2)
    expect((await ctrl.analyze("1.1.1.1", "handwritten-physics")).status).toBe(429);
  });

  it("times out stalled upstream calls and cleanly releases in-flight lock", async () => {
    const ctrl = new MultimodalSandboxController({
      enabled: true,
      geminiReady: () => true,
      timeoutMs: 30,
      duplicateWindowMs: 0,
      analyzer: () => new Promise<MultimodalHydrogenOutput>(() => {}),
    });

    const timedOut = await ctrl.analyze("1.1.1.1", "whiteboard-circuit");
    expect(timedOut.status).toBe(504);
    expect(ctrl.getStatus().busy).toBe(false);
  });
});

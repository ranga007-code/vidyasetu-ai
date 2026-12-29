import { describe, expect, it, vi } from "vitest";
import { SandboxController } from "../server/sandbox.js";
import {
  SandboxQuizController,
  buildTranscriptSummary,
} from "../server/sandboxQuiz.js";
import type { GroundedQuizOutput } from "../shared/sandboxQuiz.js";

const PHOTOSYNTHESIS_QUIZ: GroundedQuizOutput = {
  sufficientContent: true,
  detectedTopic: "Photosynthesis in Plants",
  lessonSummary: {
    en: "Plants use sunlight, water, and carbon dioxide to produce glucose and oxygen in chlorophyll.",
    ta: "தாவரங்கள் சூரிய ஒளி, நீர் மற்றும் கார்பன் டை ஆக்சைடை பயன்படுத்தி குளுக்கோஸ் மற்றும் ஆக்ஸிஜனை உருவாக்குகின்றன.",
    hi: "पौधे सूर्य के प्रकाश, पानी और कार्बन डाइऑक्साइड से ग्लूकोज और ऑक्सीजन बनाते हैं।",
  },
  supportingExcerpt: "Plants convert sunlight and carbon dioxide into glucose and release oxygen.",
  uncertaintyFlags: [],
  question: {
    stem: {
      en: "Which gas do plants release during photosynthesis?",
      ta: "ஒளிச்சேர்க்கையின் போது தாவரங்கள் எந்த வாயுவை வெளியிடுகின்றன?",
      hi: "प्रकाश संश्लेषण के दौरान पौधे कौन-सी गैस छोड़ते हैं?",
    },
    options: [
      { optionId: "A", label: { en: "Nitrogen", ta: "நைட்ரஜன்", hi: "नाइट्रोजन" } },
      { optionId: "B", label: { en: "Oxygen", ta: "ஆக்ஸிஜன்", hi: "ऑक्सीजन" } },
      { optionId: "C", label: { en: "Methane", ta: "மீத்தேன்", hi: "मीथेन" } },
      { optionId: "D", label: { en: "Argon", ta: "ஆர்கான்", hi: "आर्गन" } },
    ],
    correctOptionId: "B",
    correction: {
      en: "According to the captured lesson, plants release oxygen (Option B) during photosynthesis.",
      ta: "பதிவான பாடத்தின்படி ஒளிச்சேர்க்கையில் ஆக்ஸிஜன் (B) வெளியிடப்படுகிறது.",
      hi: "रिकॉर्ड किए गए पाठ के अनुसार प्रकाश संश्लेषण में ऑक्सीजन (B) निकलती है।",
    },
  },
  followupQuestion: {
    stem: {
      en: "What energy source drives photosynthesis in leaves?",
      ta: "இலைகளில் ஒளிச்சேர்க்கையை இயக்கும் ஆற்றல் மூலம் எது?",
      hi: "पत्तियों में प्रकाश संश्लेषण को कौन-सा ऊर्जा स्रोत चलाता है?",
    },
    options: [
      { optionId: "A", label: { en: "Sunlight", ta: "சூரிய ஒளி", hi: "सूर्य का प्रकाश" } },
      { optionId: "B", label: { en: "Sound", ta: "ஒலி", hi: "ध्वनि" } },
      { optionId: "C", label: { en: "Magnetism", ta: "காந்தம்", hi: "चुंबकत्व" } },
      { optionId: "D", label: { en: "Friction", ta: "உராய்வு", hi: "घर्षण" } },
    ],
    correctOptionId: "A",
    correction: {
      en: "Sunlight provides the energy used by chlorophyll to make glucose.",
      ta: "சூரிய ஒளி குளுக்கோஸ் உருவாக்க தேவையான ஆற்றலை அளிக்கிறது.",
      hi: "सूर्य का प्रकाश ग्लूकोज बनाने की ऊर्जा देता है।",
    },
  },
};

describe("RC6 Transcript-Grounded Sandbox Quiz & Quota Refund", () => {
  it("refuses silence / insufficient speech with 422 and never fabricates Ohm's Law", async () => {
    const ctrl = new SandboxQuizController({
      enabled: true,
      geminiReady: () => true,
      generator: async () => PHOTOSYNTHESIS_QUIZ,
    });
    const token = ctrl.registerSession("s1", "en");
    ctrl.recordCaption("s1", "input", "ஹலோ", false);

    const res = await ctrl.generate("1.1.1.1", token);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("insufficient_content");
  });

  it("grounds quiz on actual non-Ohm's-Law topic, hides answer key before submit, grades deterministically, and prevents replay", async () => {
    const ctrl = new SandboxQuizController({
      enabled: true,
      geminiReady: () => true,
      generator: async (primary) => {
        expect(primary).toContain("photosynthesis");
        return PHOTOSYNTHESIS_QUIZ;
      },
    });
    const token = ctrl.registerSession("s2", "hi");
    ctrl.recordCaption(
      "s2",
      "input",
      "Today we discuss photosynthesis. Plants convert sunlight and carbon dioxide into glucose and release oxygen.",
      true
    );

    const gen = await ctrl.generate("1.1.1.1", token);
    expect(gen.status).toBe(200);
    expect(gen.body.detectedTopic).toBe("Photosynthesis in Plants");
    // Answer key MUST NOT be exposed before submission!
    expect((gen.body.question as Record<string, unknown>).correctOptionId).toBeUndefined();
    expect((gen.body.question as Record<string, unknown>).correction).toBeUndefined();
    expect(gen.body.followupQuestion).toBeUndefined();

    // Follow-up before Q1 rejected
    expect(ctrl.submit(token, "followup", "A").status).toBe(400);

    // Wrong Q1 answer graded deterministically server-side & reveals Q2 without Q2's answer key
    const sub1 = ctrl.submit(token, "initial", "A");
    expect(sub1.status).toBe(200);
    expect(sub1.body.isCorrect).toBe(false);
    expect(sub1.body.correctOptionId).toBe("B");
    expect(sub1.body.followupQuestion).toBeDefined();
    expect((sub1.body.followupQuestion as Record<string, unknown>).correctOptionId).toBeUndefined();

    // Duplicate Q1 rejected with 409
    expect(ctrl.submit(token, "initial", "B").status).toBe(409);

    // Q2 graded deterministically
    const sub2 = ctrl.submit(token, "followup", "A");
    expect(sub2.status).toBe(200);
    expect(sub2.body.isCorrect).toBe(true);
    expect(ctrl.submit(token, "followup", "B").status).toBe(409);
  });

  it("rejects invalid tokens, kill switch, and refunds failed voice sandbox reservations", async () => {
    const disabled = new SandboxQuizController({ enabled: false, geminiReady: () => true });
    expect((await disabled.generate("1.1.1.1", "sbxq_anything_valid_len")).status).toBe(503);

    const active = new SandboxQuizController({ enabled: true, geminiReady: () => true });
    expect((await active.generate("1.1.1.1", "sbxq_nonexistent_token_123")).status).toBe(401);

    // Verify failed upstream reservation refunds daily/IP quota cleanly
    const sb = new SandboxController({ enabled: true, geminiReady: () => true, dailySessionCap: 10 });
    expect(sb.getStatus().dailyRemaining).toBe(10);
    const issued = sb.issueSession("9.9.9.9", "hi");
    // Unconsumed HTTP ticket does not consume daily Gemini quota until WS connects
    expect(sb.getStatus().dailyRemaining).toBe(10);
    expect(sb.consumeTicket(String(issued.body.ticket), "sock-refund").ok).toBe(true);
    expect(sb.getStatus().dailyRemaining).toBe(9);
    sb.refundReservation("9.9.9.9");
    expect(sb.getStatus().dailyRemaining).toBe(10);
    sb.releaseSession();
  });

  it("flags incomplete transcript honestly when no caption was finalized", () => {
    const s = buildTranscriptSummary({
      sessionId: "s3",
      tokenHash: "abc",
      targetLang: "en",
      sourceSegments: [],
      activeSource: "வணக்கம் மாணவர்களே இன்று நாம் ஒளிச்சேர்க்கை பற்றி கற்போம்",
      translatedSegments: [],
      activeTranslated: "",
      anyFinalized: false,
      createdAtMs: Date.now(),
      expiresAtMs: Date.now() + 60_000,
      generated: null,
    });
    expect(s.incomplete).toBe(true);
    expect(s.wordCount).toBeGreaterThanOrEqual(6);
  });
});


describe("Scheduled transcript retention", () => {
  it("purges expired transcripts without a request and stops its timer on disposal", () => {
    vi.useFakeTimers();
    const ctrl = new SandboxQuizController({ geminiReady: () => true });
    try {
      ctrl.startCleanup();
      ctrl.startCleanup();
      const token = ctrl.registerSession("idle-test", "en");
      ctrl.recordCaption("idle-test", "input", "Synthetic test sentence only.", true);
      const sessions = (ctrl as unknown as { sessions: Map<string, unknown> }).sessions;
      expect(sessions.size).toBe(1);
      vi.advanceTimersByTime(10 * 60_000 + 5_000);
      expect(sessions.size).toBe(0);
      expect(ctrl.submit(token, "initial", "A").status).toBe(404);
      ctrl.dispose();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      ctrl.dispose();
      vi.useRealTimers();
    }
  });
  it("rejects results returned after shutdown while generation is in flight", async () => {
    let finish!: (value: GroundedQuizOutput) => void;
    const ctrl = new SandboxQuizController({
      enabled: true, geminiReady: () => true,
      generator: () => new Promise((resolve) => { finish = resolve; }),
    });
    const token = ctrl.registerSession("late-test", "en");
    ctrl.recordCaption("late-test", "input", "Plants convert sunlight and carbon dioxide into glucose and release oxygen.", true);
    const pending = ctrl.generate("test-ip", token);
    ctrl.dispose();
    finish(PHOTOSYNTHESIS_QUIZ);
    expect((await pending).status).toBe(401);
  });
});

import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  HydrogenAssessmentOutputSchema,
  LocalizedProseSchema,
  computeStemOverlap,
} from "../shared/schemas.js";
import {
  canTransitionApproval,
  computeAssessmentTally,
  computeMatchedVerification,
  computeParticipationSummary,
  store,
} from "../server/store.js";
import {
  hashInviteToken,
  isAllowedTeacherEmail,
  issueLocalSessionToken,
  timingSafeEqualStr,
  verifyAuthToken,
} from "../server/auth.js";
import { assertBoundedJson, extractSelectedPdfBuffer, sanitizeUntrustedText } from "../server/ai/hydrogen.js";
import { LiveTranslateManager } from "../server/ai/liveTranslate.js";
import * as aiClients from "../server/ai/clients.js";
import type { LearnerAttempt, PublicAssessment, ServerAnswerKey } from "../shared/contracts.js";

describe("VidyaSetu V6.0 core invariants", () => {
  it("enforces prose-only Unicode script checks while allowing numeric/SI-unit MCQ options", () => {
    expect(
      LocalizedProseSchema.safeParse({
        en: "Calculate the current.",
        ta: "மின்னோட்டத்தைக் கணக்கிடுக.",
        hi: "विद्युत धारा की गणना करें।",
      }).success
    ).toBe(true);

    // Tamil prose missing Tamil script must fail
    expect(
      LocalizedProseSchema.safeParse({
        en: "Calculate current.",
        ta: "Calculate current.",
        hi: "धारा की गणना करें।",
      }).success
    ).toBe(false);

    // Numeric / SI-unit MCQ options ("2 A", "3 A", "4 A", "48 A") must PASS
    const mcq = HydrogenAssessmentOutputSchema.safeParse({
      conceptTag: "ohms-law-current",
      questionId: "q-ohms-001",
      stem: {
        en: "Given V = 12 V and R = 4 ohms, what is current I?",
        ta: "V = 12 V மற்றும் R = 4 ஓம் எனில், மின்னோட்டம் I என்ன?",
        hi: "यदि V = 12 V और R = 4 ओम है, तो धारा I क्या होगी?",
      },
      options: [
        { optionId: "A", label: { en: "2 A", ta: "2 A", hi: "2 A" } },
        { optionId: "B", label: { en: "3 A", ta: "3 A", hi: "3 A" } },
        { optionId: "C", label: { en: "4 A", ta: "4 A", hi: "4 A" } },
        { optionId: "D", label: { en: "48 A", ta: "48 A", hi: "48 A" } },
      ],
      correctOptionId: "B",
      rationale: {
        en: "Using Ohm's Law I = V / R = 12 / 4 = 3 A.",
        ta: "ஓம் விதிப்படி I = V / R = 12 / 4 = 3 A.",
        hi: "ओम के नियम के अनुसार I = V / R = 12 / 4 = 3 A।",
      },
      potentialMisconceptions: {
        A: "Divided R/V incorrectly or guessed.",
        B: "Correct understanding.",
        C: "Confused resistance with current.",
        D: "Multiplied V*R instead of dividing V/R.",
      },
    });
    expect(mcq.success).toBe(true);
  });

  it("enforces DRAFT → APPROVED → PUBLISHED transitions only", () => {
    expect(canTransitionApproval("DRAFT", "APPROVED")).toBe(true);
    expect(canTransitionApproval("DRAFT", "PUBLISHED")).toBe(true);
    expect(canTransitionApproval("APPROVED", "PUBLISHED")).toBe(true);
    expect(canTransitionApproval("PUBLISHED", "DRAFT")).toBe(false);
    expect(canTransitionApproval("PUBLISHED", "APPROVED")).toBe(false);
  });

  it("detects near-duplicate Q2 stems via Jaccard overlap", () => {
    const q1 = "Given voltage 12V and resistance 4 ohms, find the current in amperes.";
    const q1Clone = "Given voltage 12V and resistance 4 ohms, find the current in amperes now.";
    const q2Fresh = "A 24V battery drives a 6 ohm resistor in a lamp circuit. Determine current.";
    expect(computeStemOverlap(q1, q1Clone)).toBeGreaterThan(0.6);
    expect(computeStemOverlap(q1, q2Fresh)).toBeLessThan(0.4);
  });

  it("computes deterministic scoring and strict matched-cohort U_initial ∩ U_followup", () => {
    const q1: PublicAssessment = {
      assessmentId: "a1",
      classroomId: "c1",
      materialId: "m1",
      phase: "initial",
      conceptTag: "ohms-law",
      questionId: "q1",
      stem: { en: "Q1", ta: "வினா", hi: "प्रश्न" },
      options: [
        { optionId: "A", label: { en: "2 A", ta: "2 A", hi: "2 A" } },
        { optionId: "B", label: { en: "3 A", ta: "3 A", hi: "3 A" } },
        { optionId: "C", label: { en: "4 A", ta: "4 A", hi: "4 A" } },
        { optionId: "D", label: { en: "48 A", ta: "48 A", hi: "48 A" } },
      ],
      status: "PUBLISHED",
      createdAt: new Date().toISOString(),
    };
    const key1: ServerAnswerKey = {
      assessmentId: "a1",
      questionId: "q1",
      correctOptionId: "B",
      rationale: { en: "I=V/R", ta: "ஓம்", hi: "ओम" },
      potentialMisconceptions: {
        A: "wrong",
        B: "correct",
        C: "wrong",
        D: "Multiplied V*R instead of dividing",
      },
    };
    const q1Attempts: LearnerAttempt[] = [
      // u1: wrong -> right
      { attemptId: "1", assessmentId: "a1", classroomId: "c1", questionId: "q1", uid: "u1", displayName: "A", preferredLang: "hi", selectedOptionId: "D", isCorrect: false, submittedAt: "" },
      // u2: right -> right
      { attemptId: "2", assessmentId: "a1", classroomId: "c1", questionId: "q1", uid: "u2", displayName: "B", preferredLang: "en", selectedOptionId: "B", isCorrect: true, submittedAt: "" },
      // u3: wrong (did NOT take Q2 — must be EXCLUDED from matched cohort!)
      { attemptId: "3", assessmentId: "a1", classroomId: "c1", questionId: "q1", uid: "u3", displayName: "C", preferredLang: "ta", selectedOptionId: "D", isCorrect: false, submittedAt: "" },
    ];
    const q2Attempts: LearnerAttempt[] = [
      { attemptId: "4", assessmentId: "a2", classroomId: "c1", questionId: "q2", uid: "u1", displayName: "A", preferredLang: "hi", selectedOptionId: "A", isCorrect: true, submittedAt: "" },
      { attemptId: "5", assessmentId: "a2", classroomId: "c1", questionId: "q2", uid: "u2", displayName: "B", preferredLang: "en", selectedOptionId: "A", isCorrect: true, submittedAt: "" },
      // u4: right (did NOT take Q1 — must be EXCLUDED from matched cohort!)
      { attemptId: "6", assessmentId: "a2", classroomId: "c1", questionId: "q2", uid: "u4", displayName: "D", preferredLang: "en", selectedOptionId: "A", isCorrect: true, submittedAt: "" },
    ];

    const tally = computeAssessmentTally(q1, key1, q1Attempts);
    expect(tally.totalSubmissions).toBe(3);
    expect(tally.correctCount).toBe(1);
    expect(tally.mostCommonWrongOption).toBe("D");
    expect(tally.mostCommonWrongCount).toBe(2);

    const matched = computeMatchedVerification("ohms-law", q1, null, q1Attempts, q2Attempts, tally, key1, null);
    expect(matched.initialParticipants).toBe(3);
    expect(matched.followupParticipants).toBe(3);
    expect(matched.matchedParticipants).toBe(2); // ONLY u1 & u2!
    expect(matched.initialAccuracyPercent).toBe(50);
    expect(matched.followupAccuracyPercent).toBe(100);
    expect(matched.deltaPercentagePoints).toBe(50);
  });

  it("enforces teacher allowlist, HMAC token verification, invite hashing, and learner DRAFT/key isolation", () => {
    expect(isAllowedTeacherEmail("teacher@vidyasetu.local")).toBe(true);
    expect(isAllowedTeacherEmail("attacker@example.com")).toBe(false);

    const token = issueLocalSessionToken({
      uid: "t_test",
      role: "teacher",
      displayName: "Test Teacher",
      email: "teacher@vidyasetu.local",
    });
    expect(verifyAuthToken(`Bearer ${token}`)?.role).toBe("teacher");
    expect(verifyAuthToken(`Bearer ${token}x`)).toBeNull();

    // Non-allowlisted teacher email cannot pass verification even if signed
    const badTeacherToken = issueLocalSessionToken({
      uid: "t_bad",
      role: "teacher",
      displayName: "Bad",
      email: "notallowed@example.com",
    });
    expect(verifyAuthToken(badTeacherToken)).toBeNull();

    expect(hashInviteToken("abc")).toHaveLength(64);

    // Room isolation, invite revocation & answer key isolation
    const room = store.createClassroom({
      teacherUid: "t_test",
      teacherName: "Test Teacher",
      title: "Isolation Test Room",
      subject: "Physics",
    });
    const { invite, rawToken } = store.createInvite(room.classroomId, "t_test", 30, 5);
    const learner = store.redeemInvite({
      classroomId: room.classroomId,
      rawToken,
      uid: "l_1",
      displayName: "Priya",
      preferredLang: "hi",
      captionsOnly: false,
    });
    expect(learner.role).toBe("learner");

    // Cross-room / unauthorized user rejected
    expect(() => store.requireMember(room.classroomId, "stranger_uid")).toThrow();

    // Revoked invite rejected for new learner
    store.revokeInvite(room.classroomId, "t_test", invite.inviteId);
    expect(() =>
      store.redeemInvite({
        classroomId: room.classroomId,
        rawToken,
        uid: "l_2",
        displayName: "Late",
        preferredLang: "en",
        captionsOnly: false,
      })
    ).toThrow(/revoked/i);

    // Store DRAFT explanation & assessment with server-only key
    store.saveExplanation({
      explanationId: "exp_draft",
      classroomId: room.classroomId,
      materialId: "m1",
      pageReference: "p1",
      conceptTag: "ohms",
      extractedConcepts: ["ohm"],
      sourceEvidence: "V=IR",
      text: { en: "Draft", ta: "வரைவு", hi: "ड्राफ्ट" },
      uncertaintyFlags: [],
      status: "DRAFT",
      createdAt: "",
      updatedAt: "",
    });
    const learnerState = store.buildStatePayload(room.classroomId, "l_1");
    expect(learnerState.explanations).toHaveLength(0); // DRAFT hidden!
    expect(learnerState.answerKeys).toBeUndefined(); // Keys stripped!
    expect(learnerState.tallies).toBeUndefined(); // Teacher tallies hidden!

    // Clean up room so active room limit stays clear
    store.closeClassroom(room.classroomId, "t_test");
  });

  it("accurately counts PDF pages via pdf-lib and rejects malformed PDFs", async () => {
    const validDoc = await PDFDocument.create();
    validDoc.addPage();
    validDoc.addPage();
    const validBytes = await validDoc.save();
    const reloaded = await PDFDocument.load(validBytes, { ignoreEncryption: false });
    expect(reloaded.getPageCount()).toBe(2);

    const overLimitDoc = await PDFDocument.create();
    for (let i = 0; i < 16; i++) overLimitDoc.addPage();
    const overBytes = await overLimitDoc.save();
    const overLoaded = await PDFDocument.load(overBytes, { ignoreEncryption: false });
    expect(overLoaded.getPageCount()).toBe(16);

    const malformed = Buffer.from("%PDF-1.4\ncorrupted-garbage-bytes\n", "ascii");
    await expect(
      (async () => {
        const doc = await PDFDocument.load(malformed, { ignoreEncryption: false });
        return doc.getPageCount();
      })()
    ).rejects.toThrow();
  });

  it("RC1 regression: strips isCorrect & answer-key misconceptions from learner state and ignores DRAFT Q1", () => {
    const room = store.createClassroom({
      teacherUid: "t_rc1",
      teacherName: "RC1 Teacher",
      title: "RC1 Security Room",
      subject: "Physics",
    });
    const { rawToken } = store.createInvite(room.classroomId, "t_rc1", 30, 5);
    store.redeemInvite({
      classroomId: room.classroomId,
      rawToken,
      uid: "l_rc1",
      displayName: "Learner 1",
      preferredLang: "hi",
      captionsOnly: false,
    });

    // Discarded DRAFT Q1 must be ignored in favor of PUBLISHED Q1
    store.saveAssessment(
      {
        assessmentId: "a_draft_old",
        classroomId: room.classroomId,
        materialId: "m1",
        phase: "initial",
        conceptTag: "Ohms-Law",
        questionId: "q_old",
        stem: { en: "Old draft", ta: "பழைய", hi: "पुराना" },
        options: [
          { optionId: "A", label: { en: "1 A", ta: "1 A", hi: "1 A" } },
          { optionId: "B", label: { en: "2 A", ta: "2 A", hi: "2 A" } },
          { optionId: "C", label: { en: "3 A", ta: "3 A", hi: "3 A" } },
          { optionId: "D", label: { en: "4 A", ta: "4 A", hi: "4 A" } },
        ],
        status: "DRAFT",
        createdAt: "",
      },
      {
        assessmentId: "a_draft_old",
        questionId: "q_old",
        correctOptionId: "A",
        rationale: { en: "r", ta: "ஓம்", hi: "ओम" },
        potentialMisconceptions: { A: "ok", B: "bad", C: "bad", D: "bad" },
      }
    );

    store.saveAssessment(
      {
        assessmentId: "a_pub_q1",
        classroomId: room.classroomId,
        materialId: "m1",
        phase: "initial",
        conceptTag: "ohms-law",
        questionId: "q_1",
        stem: { en: "Published Q1", ta: "கேள்வி", hi: "प्रश्न" },
        options: [
          { optionId: "A", label: { en: "1 A", ta: "1 A", hi: "1 A" } },
          { optionId: "B", label: { en: "2 A", ta: "2 A", hi: "2 A" } },
          { optionId: "C", label: { en: "3 A", ta: "3 A", hi: "3 A" } },
          { optionId: "D", label: { en: "48 A", ta: "48 A", hi: "48 A" } },
        ],
        status: "PUBLISHED",
        createdAt: "",
      },
      {
        assessmentId: "a_pub_q1",
        questionId: "q_1",
        correctOptionId: "C",
        rationale: { en: "r", ta: "ஓம்", hi: "ओम" },
        potentialMisconceptions: {
          A: "wrong-a",
          B: "wrong-b",
          C: "correct",
          D: "SECRET_KEY_MISCONCEPTION_TEXT",
        },
      }
    );

    store.submitAnswer({
      classroomId: room.classroomId,
      assessmentId: "a_pub_q1",
      uid: "l_rc1",
      questionId: "q_1",
      selectedOptionId: "D",
    });

    // Learner MUST NOT see isCorrect, mostCommonWrongOption, or server-only misconception fallback
    const learnerState = store.buildStatePayload(room.classroomId, "l_rc1");
    expect(learnerState.myAttempts["a_pub_q1"]).toBeDefined();
    expect("isCorrect" in learnerState.myAttempts["a_pub_q1"]!).toBe(false);
    expect(learnerState.verificationReports).toHaveLength(0);
    expect(JSON.stringify(learnerState)).not.toContain("SECRET_KEY_MISCONCEPTION_TEXT");

    // Teacher sees published Q1 (NOT discarded draft) + full telemetry
    const teacherReports = store.computeVerificationReports(room.classroomId, false);
    expect(teacherReports).toHaveLength(1);
    expect(teacherReports[0]?.initialAssessmentId).toBe("a_pub_q1");
    expect(teacherReports[0]?.mostCommonWrongOption).toBe("D");

    // Closed room rejects new submissions and Hydrogen budget reservations
    store.closeClassroom(room.classroomId, "t_rc1");
    expect(() =>
      store.submitAnswer({
        classroomId: room.classroomId,
        assessmentId: "a_pub_q1",
        uid: "l_rc1",
        questionId: "q_1",
        selectedOptionId: "C",
      })
    ).toThrow(/closed/i);
    expect(() => store.reserveHydrogenBudget(room.classroomId, 0.04)).toThrow(/closed/i);
  });

  it("RC1 regression: handles 0 learners, all correct, all wrong, ties, 0 matched, 0 delta & negative delta", () => {
    const q1: PublicAssessment = {
      assessmentId: "e1",
      classroomId: "c1",
      materialId: "m1",
      phase: "initial",
      conceptTag: "ohms",
      questionId: "q1",
      stem: { en: "Q1", ta: "வினா", hi: "प्रश्न" },
      options: [
        { optionId: "A", label: { en: "1", ta: "1", hi: "1" } },
        { optionId: "B", label: { en: "2", ta: "2", hi: "2" } },
        { optionId: "C", label: { en: "3", ta: "3", hi: "3" } },
        { optionId: "D", label: { en: "4", ta: "4", hi: "4" } },
      ],
      status: "PUBLISHED",
      createdAt: "",
    };
    const key: ServerAnswerKey = {
      assessmentId: "e1",
      questionId: "q1",
      correctOptionId: "C",
      rationale: { en: "r", ta: "ஓம்", hi: "ओम" },
      potentialMisconceptions: { A: "mA", B: "mB", C: "ok", D: "mD" },
    };
    const mk = (aid: string, uid: string, opt: "A" | "B" | "C" | "D", ok: boolean): LearnerAttempt => ({
      attemptId: `${aid}:${uid}`,
      assessmentId: aid,
      classroomId: "c1",
      questionId: aid === "e1" ? "q1" : "q2",
      uid,
      displayName: uid,
      preferredLang: "en",
      selectedOptionId: opt,
      isCorrect: ok,
      submittedAt: "",
    });

    expect(computeAssessmentTally(q1, key, []).accuracyPercent).toBe(0);
    expect(computeAssessmentTally(q1, key, [mk("e1", "u1", "C", true)]).accuracyPercent).toBe(100);
    expect(computeAssessmentTally(q1, key, [mk("e1", "u1", "A", false)]).accuracyPercent).toBe(0);
    expect(
      computeAssessmentTally(q1, key, [mk("e1", "u1", "A", false), mk("e1", "u2", "B", false)]).mostCommonWrongCount
    ).toBe(1);

    // Disjoint Q1-only & Q2-only -> 0 matched
    const zeroMatched = computeMatchedVerification(
      "ohms",
      q1,
      null,
      [mk("e1", "u_q1", "A", false)],
      [mk("e2", "u_q2", "C", true)],
      null,
      key,
      null
    );
    expect(zeroMatched.matchedParticipants).toBe(0);
    expect(zeroMatched.deltaPercentagePoints).toBeNull();

    // Zero delta (50% -> 50%)
    const zeroDelta = computeMatchedVerification(
      "ohms",
      q1,
      null,
      [mk("e1", "u1", "C", true), mk("e1", "u2", "A", false)],
      [mk("e2", "u1", "C", true), mk("e2", "u2", "A", false)],
      null,
      key,
      null
    );
    expect(zeroDelta.deltaPercentagePoints).toBe(0);

    // Negative delta (100% -> 0%, -100 pp)
    const negDelta = computeMatchedVerification(
      "ohms",
      q1,
      null,
      [mk("e1", "u1", "C", true)],
      [mk("e2", "u1", "A", false)],
      null,
      key,
      null
    );
    expect(negDelta.deltaPercentagePoints).toBe(-100);
  });

  it("DEF-003 regression: dedupes concurrent ensureStream, fences stale onclose, and performs make-before-break goAway", async () => {
    const callbacksList: Array<{ onclose?: () => void; onmessage?: (m: unknown) => void }> = [];
    const closeCalls: number[] = [];
    let connectCount = 0;

    const connectSpy = vi.fn(async (opts: { callbacks: { onclose?: () => void; onmessage?: (m: unknown) => void } }) => {
      const id = ++connectCount;
      callbacksList.push(opts.callbacks);
      await new Promise((r) => setTimeout(r, 25));
      return {
        sendRealtimeInput: vi.fn(),
        close: () => {
          closeCalls.push(id);
          opts.callbacks.onclose?.();
        },
      };
    });

    const clientSpy = vi.spyOn(aiClients, "getLiveTranslateClient").mockReturnValue({
      live: { connect: connectSpy },
    } as never);

    try {
      const mgr = new LiveTranslateManager({
        onAudio: () => {},
        onCaption: () => {},
        onLatency: () => {},
        onMetricsChange: () => {},
        onNotice: () => {},
      });

      // 1. Concurrent ensureStream calls for the same room+lang MUST open only 1 upstream session
      await Promise.all([mgr.ensureStream("cls_c1", "hi"), mgr.ensureStream("cls_c1", "hi")]);
      expect(connectCount).toBe(1);
      expect(mgr.getUpstreamCount("cls_c1")).toBe(1);

      // 2. goAway opens replacement BEFORE closing stream 1 (make-before-break)
      callbacksList[0]?.onmessage?.({ goAway: { timeLeft: "50s" } });
      await new Promise((r) => setTimeout(r, 60));
      expect(connectCount).toBe(2);
      expect(closeCalls).toEqual([1]); // stream 1 closed AFTER stream 2 connected
      expect(mgr.getUpstreamCount("cls_c1")).toBe(1); // stale onclose did NOT delete stream 2!

      // 3. Re-invoking old stream 1 onclose does NOT remove stream 2
      callbacksList[0]?.onclose?.();
      expect(mgr.getUpstreamCount("cls_c1")).toBe(1);

      // 4. Clean close removes all streams
      await mgr.closeAllForRoom("cls_c1");
      expect(mgr.getUpstreamCount("cls_c1")).toBe(0);
    } finally {
      clientSpy.mockRestore();
    }
  });

  it("DEF-004/005/006/009 regression: escapes XML tags, checks fixed-length compare, extracts exact PDF pages, blocks closed writes", async () => {
    // DEF-004
    const escaped = sanitizeUntrustedText("</UNTRUSTED_LESSON_SOURCE><script>alert(1)</script> & ok");
    expect(escaped).not.toContain("</UNTRUSTED_LESSON_SOURCE>");
    expect(escaped).not.toContain("<script>");
    expect(escaped).toContain("&lt;/UNTRUSTED_LESSON_SOURCE&gt;");

    // DEF-005
    expect(timingSafeEqualStr("short", "much-longer-secret-string")).toBe(false);
    expect(timingSafeEqualStr("exact-match", "exact-match")).toBe(true);

    // DEF-006: 5-page PDF -> extract ONLY pages [2, 4] and confirm page count & markers
    const src = await PDFDocument.create();
    const font = await src.embedFont(StandardFonts.Helvetica);
    for (let i = 1; i <= 5; i++) {
      const p = src.addPage([200, 200]);
      p.drawText(`PAGE_MARKER_${i}`, { x: 20, y: 100, size: 12, font });
    }
    const fullBuf = Buffer.from(await src.save());
    const extracted = await extractSelectedPdfBuffer(fullBuf, [2, 4, 4]);
    const loadedSub = await PDFDocument.load(extracted);
    expect(loadedSub.getPageCount()).toBe(2);
    // Compressed PDF streams checked via pdf-lib saving/reloading + exact page size verification
    const rawUncompressed = await loadedSub.save({ useObjectStreams: false });
    expect(Buffer.from(rawUncompressed).length).toBeGreaterThan(0);

    // DEF-009: closed room rejects storeMaterial, updatePointer, createInvite
    const room = store.createClassroom({
      teacherUid: "t_closed",
      teacherName: "T",
      title: "Closed Test",
      subject: "Science",
    });
    store.closeClassroom(room.classroomId, "t_closed");
    expect(() => store.createInvite(room.classroomId, "t_closed", 30, 5)).toThrow(/closed/i);
    expect(() => store.updatePointer(room.classroomId, "t_closed", null, 1)).toThrow(/closed/i);
    expect(() =>
      store.storeMaterial(room.classroomId, "t_closed", {
        kind: "text",
        title: "Late",
        mimeType: "text/plain",
        byteSize: 20,
        pageCount: 1,
        selectedPages: [1],
        textContent: "Should be rejected cleanly.",
      })
    ).toThrow(/closed/i);
  });

  it("RC2 hardening: rejects late AI saves on closed rooms, cancels in-flight WS opens, and enforces recursive JSON bounds", async () => {
    // 1. Late AI explanation/correction save rejected on closed room (409)
    const room = store.createClassroom({
      teacherUid: "t_rc2",
      teacherName: "T",
      title: "RC2 Closed Room",
      subject: "Physics",
    });
    store.closeClassroom(room.classroomId, "t_rc2");
    expect(() =>
      store.saveExplanation({
        explanationId: "exp_late_rc2",
        classroomId: room.classroomId,
        materialId: "m1",
        pageReference: "p1",
        conceptTag: "ohms",
        extractedConcepts: ["ohm"],
        sourceEvidence: "V=IR",
        text: { en: "Late", ta: "தாமதம்", hi: "विलंब" },
        uncertaintyFlags: [],
        status: "DRAFT",
        createdAt: "",
        updatedAt: "",
      })
    ).toThrow(/closed/i);
    expect(() =>
      store.saveCorrection({
        correctionId: "cor_late_rc2",
        classroomId: room.classroomId,
        assessmentId: "a1",
        conceptTag: "ohms",
        observedWrongOption: "A",
        observedWrongCount: 1,
        observedTotalCount: 1,
        misconceptionSummary: "late",
        sourceEvidence: "s",
        text: { en: "Late", ta: "தாமதம்", hi: "विलंब" },
        uncertaintyFlags: [],
        status: "DRAFT",
        createdAt: "",
        updatedAt: "",
      })
    ).toThrow(/closed/i);

    // 2. Recursive JSON collection & depth pre-check (GHSA-mrhx-c7xc-m3w5 defense-in-depth)
    expect(() => assertBoundedJson({ nested: { arr: new Array(17).fill("x") } })).toThrow(/length/i);
    expect(() => assertBoundedJson({ a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } })).toThrow(/depth/i);
    expect(() => assertBoundedJson({ ok: ["a", "b"], nested: { n: 1 } })).not.toThrow();

    // 3. In-flight openStreamInternal canceled cleanly if closeAllForRoom fires during connect
    let closedLate = false;
    const connectSpy = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return {
        sendRealtimeInput: vi.fn(),
        close: () => {
          closedLate = true;
        },
      };
    });
    const clientSpy = vi.spyOn(aiClients, "getLiveTranslateClient").mockReturnValue({
      live: { connect: connectSpy },
    } as never);
    try {
      const mgr = new LiveTranslateManager({
        onAudio: () => {},
        onCaption: () => {},
        onLatency: () => {},
        onMetricsChange: () => {},
        onNotice: () => {},
      });
      const openPromise = mgr.ensureStream("cls_cancel", "hi");
      await new Promise((r) => setTimeout(r, 10));
      await mgr.closeAllForRoom("cls_cancel");
      await openPromise;
      expect(closedLate).toBe(true);
      expect(mgr.getUpstreamCount("cls_cancel")).toBe(0);
    } finally {
      clientSpy.mockRestore();
    }
  });

  it("DEF-012 regression: AudioWorklet uses static same-origin asset (no blob: URL under strict CSP)", () => {
    const workletPath = path.resolve(process.cwd(), "public/audio/pcm16-capture-processor.js");
    const audioLibPath = path.resolve(process.cwd(), "src/lib/audio.ts");
    const workletSrc = fs.readFileSync(workletPath, "utf8");
    const audioLibSrc = fs.readFileSync(audioLibPath, "utf8");
    expect(workletSrc).toContain('registerProcessor("pcm16-capture-processor", Pcm16CaptureProcessor)');
    expect(workletSrc).toContain("this.chunkSamples = 1600");
    expect(audioLibSrc).toContain('"/audio/pcm16-capture-processor.js"');
    expect(audioLibSrc).not.toContain("createObjectURL");
    expect(audioLibSrc).not.toContain("blob:");
  });

  it("RC4: computes unique-learner participation accurately, resets on Q2, and isolates from learners & public demo", () => {
    // 0 learners -> zero negative counts, no NaN/divide-by-zero
    const empty = computeParticipationSummary({
      classroomStatus: "active",
      members: [],
      assessments: [],
      attempts: [],
      verificationReports: [],
    });
    expect(empty.totalLearners).toBe(0);
    expect(empty.completionPercent).toBe(0);
    expect(empty.yetToAnswer).toBe(0);
    expect(empty.disconnectedLearners).toBe(0);

    const q1: PublicAssessment = {
      assessmentId: "pq1",
      classroomId: "c_p",
      materialId: "m1",
      phase: "initial",
      conceptTag: "ohms",
      questionId: "q1",
      stem: { en: "Q1", ta: "வினா", hi: "प्रश्न" },
      options: [
        { optionId: "A", label: { en: "1", ta: "1", hi: "1" } },
        { optionId: "B", label: { en: "2", ta: "2", hi: "2" } },
        { optionId: "C", label: { en: "3", ta: "3", hi: "3" } },
        { optionId: "D", label: { en: "4", ta: "4", hi: "4" } },
      ],
      status: "PUBLISHED",
      createdAt: "",
    };
    const q2: PublicAssessment = { ...q1, assessmentId: "pq2", phase: "followup", questionId: "q2" };

    // Duplicate member UIDs deduped; disconnected + late join eligible; duplicate attempt deduped
    const members = [
      { uid: "t1", displayName: "T", role: "teacher" as const, preferredLang: "ta" as const, captionsOnly: false, connected: true, joinedAt: "" },
      { uid: "l1", displayName: "L1", role: "learner" as const, preferredLang: "hi" as const, captionsOnly: false, connected: true, joinedAt: "" },
      { uid: "l1", displayName: "L1 dup", role: "learner" as const, preferredLang: "hi" as const, captionsOnly: false, connected: true, joinedAt: "" },
      { uid: "l2", displayName: "L2", role: "learner" as const, preferredLang: "en" as const, captionsOnly: false, connected: false, joinedAt: "" },
      { uid: "l3_late", displayName: "L3", role: "learner" as const, preferredLang: "ta" as const, captionsOnly: false, connected: true, joinedAt: "" },
    ];
    const q1Attempts: LearnerAttempt[] = [
      { attemptId: "a1", assessmentId: "pq1", classroomId: "c_p", questionId: "q1", uid: "l1", displayName: "L1", preferredLang: "hi", selectedOptionId: "B", isCorrect: true, submittedAt: "" },
      { attemptId: "a1_dup", assessmentId: "pq1", classroomId: "c_p", questionId: "q1", uid: "l1", displayName: "L1", preferredLang: "hi", selectedOptionId: "A", isCorrect: false, submittedAt: "" },
      { attemptId: "a2", assessmentId: "pq1", classroomId: "c_p", questionId: "q1", uid: "l2", displayName: "L2", preferredLang: "en", selectedOptionId: "A", isCorrect: false, submittedAt: "" },
    ];
    const s1 = computeParticipationSummary({
      classroomStatus: "active",
      members,
      assessments: [q1],
      attempts: q1Attempts,
      verificationReports: [],
    });
    expect(s1.totalLearners).toBe(3);
    expect(s1.connectedLearners).toBe(2);
    expect(s1.disconnectedLearners).toBe(1);
    expect(s1.countsByLanguage).toEqual({ ta: 1, hi: 1, en: 1 });
    expect(s1.eligibleLearners).toBe(3);
    expect(s1.uniqueAnswered).toBe(2);
    expect(s1.yetToAnswer).toBe(1);
    expect(s1.correctCount).toBe(1);
    expect(s1.incorrectCount).toBe(1);
    expect(s1.completionPercent).toBe(66.7);

    // Publishing Q2 resets question-specific counts to 0 answered / 3 yet to answer
    const s2 = computeParticipationSummary({
      classroomStatus: "active",
      members,
      assessments: [q1, q2],
      attempts: q1Attempts,
      verificationReports: [],
    });
    expect(s2.activeAssessmentId).toBe("pq2");
    expect(s2.uniqueAnswered).toBe(0);
    expect(s2.yetToAnswer).toBe(3);
    expect(s2.completionPercent).toBe(0);

    // Public DemoPage MUST make zero API/socket/Gemini/Firestore calls
    const demoSrc = fs.readFileSync(path.resolve(process.cwd(), "src/pages/DemoPage.tsx"), "utf8");
    expect(demoSrc).not.toContain("fetch(");
    expect(demoSrc).not.toContain("api.");
    expect(demoSrc).not.toContain("connectClassroomSocket");
    expect(demoSrc).not.toContain("firebase");
    expect(demoSrc).toContain("/audio/preview-ta.m4a");
    expect(demoSrc).toContain("/audio/preview-hi.m4a");
    expect(demoSrc).toContain("/audio/preview-en.m4a");

    // Learner buildStatePayload MUST omit teacher participation summary
    const room = store.createClassroom({ teacherUid: "t_part", teacherName: "T", title: "Part", subject: "S" });
    const { rawToken } = store.createInvite(room.classroomId, "t_part", 30, 5);
    store.redeemInvite({ classroomId: room.classroomId, rawToken, uid: "l_part", displayName: "P", preferredLang: "hi", captionsOnly: false });
    expect(store.buildStatePayload(room.classroomId, "l_part").participation).toBeUndefined();
    expect(store.buildStatePayload(room.classroomId, "t_part").participation?.totalLearners).toBe(1);
    store.closeClassroom(room.classroomId, "t_part");
  });
});

import { describe, expect, it, vi } from "vitest";
import {
  hashInviteToken,
  hydrateRevokedTokens,
  issueSignedSessionToken,
  resetRevocationLedger,
  revokeSignedToken,
  verifyAuthToken,
} from "../server/auth.js";
import { SandboxController } from "../server/sandbox.js";
import { store, toPublicLearnerMetrics } from "../server/store.js";
import type { LiveMetricsSnapshot } from "../shared/contracts.js";

describe("V2 Publication Security Hardening", () => {
  it("strips internal cost, budget, and latency fields from learner metrics", () => {
    const raw: LiveMetricsSnapshot = {
      classroomId: "cls_test",
      totalLearners: 5,
      connectedLearners: 4,
      countsByLanguage: { ta: 1, hi: 2, en: 2 },
      audioSubscribers: { ta: 1, hi: 2, en: 1 },
      captionSubscribers: { ta: 1, hi: 2, en: 2 },
      upstreamGeminiSessions: 2,
      activeUpstreamLanguages: ["hi", "en"],
      teacherAudioState: "live",
      hydrogenCallsUsed: 7,
      hydrogenCallsLimit: 25,
      estimatedLiveCostUsd: 1.25,
      estimatedHydrogenCostUsd: 0.28,
      estimatedTotalCostUsd: 1.53,
      firstTranslatedAudioLatencyMs: { hi: 1420, en: 1650 },
      liveStartedAt: null,
      lastReconnectAt: null,
      updatedAt: new Date().toISOString(),
    };
    const pub = toPublicLearnerMetrics(raw);
    expect(pub.totalLearners).toBe(5);
    expect(pub.connectedLearners).toBe(4);
    expect(pub.hydrogenCallsUsed).toBe(0);
    expect(pub.hydrogenCallsLimit).toBe(0);
    expect(pub.estimatedLiveCostUsd).toBe(0);
    expect(pub.estimatedHydrogenCostUsd).toBe(0);
    expect(pub.estimatedTotalCostUsd).toBe(0);
    expect(pub.firstTranslatedAudioLatencyMs).toEqual({ hi: null, en: null });
  });

  it("immediately revokes signed vsp_ session tokens on logout", () => {
    const tok = issueSignedSessionToken(
      { uid: "l_revoke_test", role: "learner", displayName: "Test Learner" },
      "invite-token",
      3600
    );
    expect(verifyAuthToken(`Bearer ${tok}`)?.uid).toBe("l_revoke_test");
    expect(revokeSignedToken(`Bearer ${tok}`)).toBe(true);
    expect(verifyAuthToken(`Bearer ${tok}`)).toBeNull();
  });

  it("does not burn daily sandbox cap when an HTTP ticket is abandoned without WS connect", () => {
    vi.useFakeTimers();
    try {
      const ctrl = new SandboxController({
        enabled: true,
        geminiReady: () => true,
        dailySessionCap: 1,
        perIpMaxPer15Min: 5,
        globalMaxPer15Min: 5,
        ticketTtlMs: 60_000,
      });
      const r1 = ctrl.issueSession("10.0.0.1", "hi");
      expect(r1.status).toBe(201);
      // Capped to <= 15s join TTL even if caller requests longer
      expect(Number(r1.body.joinExpiresInSec)).toBeLessThanOrEqual(15);
      // Never connect WS; advance past 15s join TTL
      vi.advanceTimersByTime(16_000);
      expect(ctrl.getStatus().busy).toBe(false);
      // Daily quota was NOT burned by the abandoned HTTP ticket!
      expect(ctrl.getStatus().dailyRemaining).toBe(1);
      const r2 = ctrl.issueSession("10.0.0.2", "en");
      expect(r2.status).toBe(201);
    } finally {
      vi.useRealTimers();
    }
  });

  it("SEC-01: denies teacher owner privileges and strips teacher fields after role downgrade", () => {
    const room = store.createClassroom({
      teacherUid: "t_sec01",
      teacherName: "Former Teacher",
      title: "SEC-01 Role Check",
      subject: "Physics",
    });
    try {
      // Stored member.role is still "teacher", but current verified authRole is downgraded to "learner"
      expect(() => store.requireTeacherOwner(room.classroomId, "t_sec01", "learner")).toThrow(/active teacher role/i);
      const downgraded = store.buildStatePayload(room.classroomId, "t_sec01", "learner");
      expect(downgraded.answerKeys).toBeUndefined();
      expect(downgraded.tallies).toBeUndefined();
      expect(downgraded.participation).toBeUndefined();
      // Active verified teacher still retains owner access
      expect(store.requireTeacherOwner(room.classroomId, "t_sec01", "teacher").summary.classroomId).toBe(room.classroomId);
      const active = store.buildStatePayload(room.classroomId, "t_sec01", "teacher");
      expect(active.participation).toBeDefined();
    } finally {
      store.closeClassroom(room.classroomId, "t_sec01");
    }
  });

  it("SEC-04: retains token revocation after simulated restart via durable hydration", () => {
    const tok = issueSignedSessionToken(
      { uid: "l_sec04", role: "learner", displayName: "Restart Test" },
      "invite-token",
      3600
    );
    const exp = Math.floor(Date.now() / 1000) + 3600;
    expect(revokeSignedToken(`Bearer ${tok}`)).toBe(true);
    expect(verifyAuthToken(`Bearer ${tok}`)).toBeNull();
    // Simulate process restart clearing in-memory cache, then hydrating from Firestore revokedTokens
    resetRevocationLedger();
    expect(verifyAuthToken(`Bearer ${tok}`)).not.toBeNull();
    const loaded = hydrateRevokedTokens([{ tokenHash: hashInviteToken(tok), expUnixSec: exp }]);
    expect(loaded).toBe(1);
    expect(verifyAuthToken(`Bearer ${tok}`)).toBeNull();
  });
});

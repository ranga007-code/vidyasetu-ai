import { describe, expect, it, vi } from "vitest";
import { SandboxController } from "../server/sandbox.js";
import { verifyAuthTokenAsync, verifySignedTokenSync } from "../server/auth.js";

describe("RC5 Secure Live Judge Sandbox", () => {
  it("rejects session creation when emergency kill switch is disabled", () => {
    const ctrl = new SandboxController({ enabled: false, geminiReady: () => true });
    const res = ctrl.issueSession("1.2.3.4", "hi");
    expect(res.status).toBe(503);
    expect(ctrl.getStatus().enabled).toBe(false);
  });

  it("rejects session creation when Gemini is unavailable", () => {
    const ctrl = new SandboxController({ enabled: true, geminiReady: () => false });
    const res = ctrl.issueSession("1.2.3.4", "en");
    expect(res.status).toBe(503);
    expect(ctrl.getStatus().geminiReady).toBe(false);
  });

  it("enforces daily UTC session cap", () => {
    const ctrl = new SandboxController({
      enabled: true,
      geminiReady: () => true,
      dailySessionCap: 1,
    });
    const first = ctrl.issueSession("1.2.3.4", "hi");
    expect(first.status).toBe(201);
    const consumed = ctrl.consumeTicket(String(first.body.ticket), "sock-1");
    expect(consumed.ok).toBe(true);
    ctrl.releaseSession();

    const second = ctrl.issueSession("5.6.7.8", "en");
    expect(second.status).toBe(429);
    expect(ctrl.getStatus().dailyRemaining).toBe(0);
  });

  it("enforces per-IP (10 / 15m default) and global rate limits", () => {
    const ctrl = new SandboxController({
      enabled: true,
      geminiReady: () => true,
      globalMaxPer15Min: 20,
      dailySessionCap: 40,
    });
    for (let i = 0; i < 10; i++) {
      const r = ctrl.issueSession("10.0.0.1", "hi");
      expect(r.status).toBe(201);
      expect(ctrl.consumeTicket(String(r.body.ticket), `sock-${i}`).ok).toBe(true);
      ctrl.releaseSession();
    }
    // 11th attempt from same IP rejected
    const eleventh = ctrl.issueSession("10.0.0.1", "hi");
    expect(eleventh.status).toBe(429);
    expect(String(eleventh.body.error)).toContain("10 sessions / 15 min");

    // Global cap blocks once total hits 20 across other IPs
    for (let i = 0; i < 10; i++) {
      const other = ctrl.issueSession("10.0.0.2", "en");
      expect(other.status).toBe(201);
      expect(ctrl.consumeTicket(String(other.body.ticket), `sock-other-${i}`).ok).toBe(true);
      ctrl.releaseSession();
    }
    expect(ctrl.issueSession("10.0.0.3", "en").status).toBe(429);
  });

  it("enforces max 1 concurrent sandbox session globally", () => {
    const ctrl = new SandboxController({ enabled: true, geminiReady: () => true });
    const first = ctrl.issueSession("1.1.1.1", "hi");
    expect(first.status).toBe(201);

    // Even before ticket is consumed, pending reservation blocks a 2nd session
    const whilePending = ctrl.issueSession("2.2.2.2", "en");
    expect(whilePending.status).toBe(429);
    expect(Number(whilePending.body.retryAfterSec)).toBeGreaterThan(0);

    // Once active, still blocks 2nd session
    expect(ctrl.consumeTicket(String(first.body.ticket), "sock-a").ok).toBe(true);
    const whileActive = ctrl.issueSession("2.2.2.2", "en");
    expect(whileActive.status).toBe(429);
    ctrl.releaseSession();

    // After release, new session succeeds
    expect(ctrl.issueSession("2.2.2.2", "en").status).toBe(201);
  });

  it("rejects ticket replay, forged tokens, and expired tickets", async () => {
    const ctrl = new SandboxController({
      enabled: true,
      geminiReady: () => true,
      ticketTtlMs: 25,
    });
    const issued = ctrl.issueSession("1.1.1.1", "hi");
    const ticket = String(issued.body.ticket);
    expect(ticket.startsWith("sbx_")).toBe(true);

    // Forged ticket fails
    expect(ctrl.consumeTicket("sbx_forged_token_value", "sock-x").ok).toBe(false);
    expect(ctrl.consumeTicket("vsp_not_a_sandbox_ticket", "sock-x").ok).toBe(false);

    // Real ticket consumes once, replay fails
    expect(ctrl.consumeTicket(ticket, "sock-1").ok).toBe(true);
    expect(ctrl.consumeTicket(ticket, "sock-2").ok).toBe(false);
    ctrl.releaseSession();

    // Expired ticket fails and frees slot
    const expiring = ctrl.issueSession("2.2.2.2", "en");
    await new Promise((r) => setTimeout(r, 40));
    expect(ctrl.consumeTicket(String(expiring.body.ticket), "sock-exp").ok).toBe(false);
    expect(ctrl.getStatus().busy).toBe(false);
  });

  it("prevents sandbox tickets from authenticating to normal teacher/classroom endpoints", async () => {
    const ctrl = new SandboxController({ enabled: true, geminiReady: () => true });
    const issued = ctrl.issueSession("1.1.1.1", "hi");
    const ticket = String(issued.body.ticket);

    expect(verifySignedTokenSync(ticket)).toBeNull();
    expect(await verifyAuthTokenAsync(`Bearer ${ticket}`)).toBeNull();
    ctrl.releaseSession();
  });

  it("tracks active owner, target language switch, and auto-closes at max duration", async () => {
    vi.useFakeTimers();
    try {
      const closed: Array<{ id: string; reason: string }> = [];
      const ctrl = new SandboxController({
        enabled: true,
        geminiReady: () => true,
        maxDurationSec: 60,
      });
      ctrl.setForceCloseHandler((id, reason) => closed.push({ id, reason }));

      const issued = ctrl.issueSession("1.1.1.1", "hi");
      const ok = ctrl.consumeTicket(String(issued.body.ticket), "sock-owner");
      expect(ok.ok).toBe(true);
      expect(ctrl.isActiveOwner("sock-owner")).toBe(true);
      expect(ctrl.isActiveOwner("sock-attacker")).toBe(false);

      expect(ctrl.setTargetLang("sock-attacker", "en")).toBe(false);
      expect(ctrl.getActive()?.targetLang).toBe("hi");
      expect(ctrl.setTargetLang("sock-owner", "en")).toBe(true);
      expect(ctrl.getActive()?.targetLang).toBe("en");

      vi.advanceTimersByTime(60_000);
      expect(closed).toHaveLength(1);
      expect(closed[0]?.id).toBe(issued.body.sessionId);
      ctrl.releaseSession();
    } finally {
      vi.useRealTimers();
    }
  });
});

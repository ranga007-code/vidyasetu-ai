import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { AuthSession, Role } from "../shared/contracts.js";
import { config } from "./config.js";
import { getAdminAuth } from "./firebase.js";
import { firestoreRepo } from "./persistence.js";

const SIGNING_SECRET = (() => {
  const configured = config.sessionSigningSecret.trim();
  if (config.isProduction && configured.length < 32) {
    throw new Error(
      "FATAL: SESSION_SIGNING_SECRET (>= 32 chars) must be set via Secret Manager when NODE_ENV=production."
    );
  }
  return configured || crypto.randomBytes(32).toString("hex");
})();

/** Process-local revocation ledger (SHA-256 hash -> unix exp seconds) for immediate logout invalidation. */
const revokedTokenHashes = new Map<string, number>();

export function revokeSignedToken(raw: string | undefined): boolean {
  if (!raw) return false;
  const cleaned = raw.startsWith("Bearer ") ? raw.slice(7).trim() : raw.trim();
  if (!cleaned.startsWith("vsl_") && !cleaned.startsWith("vsp_")) return false;
  const dot = cleaned.slice(4).indexOf(".");
  if (dot === -1) return false;
  try {
    const parsed = JSON.parse(
      Buffer.from(cleaned.slice(4, 4 + dot), "base64url").toString("utf8")
    ) as { exp?: number };
    const exp = Number.isFinite(parsed.exp) ? Number(parsed.exp) : Math.floor(Date.now() / 1000) + 8 * 3600;
    const nowSec = Math.floor(Date.now() / 1000);
    for (const [h, e] of revokedTokenHashes.entries()) {
      if (e <= nowSec) revokedTokenHashes.delete(h);
    }
    const tokenHash = hashInviteToken(cleaned);
    revokedTokenHashes.set(tokenHash, exp);
    void firestoreRepo
      .saveRevokedToken(tokenHash, exp)
      .catch((e) => console.error("[firestore] saveRevokedToken:", e instanceof Error ? e.message : e));
    return true;
  } catch {
    return false;
  }
}

export function hydrateRevokedTokens(entries: Array<{ tokenHash: string; expUnixSec: number }>): number {
  const nowSec = Math.floor(Date.now() / 1000);
  let loaded = 0;
  for (const e of entries) {
    if (e.tokenHash && Number.isFinite(e.expUnixSec) && e.expUnixSec > nowSec) {
      revokedTokenHashes.set(e.tokenHash, e.expUnixSec);
      loaded++;
    }
  }
  return loaded;
}

/** Test helper: clears process-local revocation cache to simulate a server restart. */
export function resetRevocationLedger(): void {
  revokedTokenHashes.clear();
}

export function isTokenRevoked(cleaned: string): boolean {
  const exp = revokedTokenHashes.get(hashInviteToken(cleaned));
  if (exp === undefined) return false;
  if (exp <= Math.floor(Date.now() / 1000)) {
    revokedTokenHashes.delete(hashInviteToken(cleaned));
    return false;
  }
  return true;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthSession;
    }
  }
}

export function hashInviteToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateInviteToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  // Hash both sides to fixed 32-byte digests so byte-length mismatches never leak timing/length
  const digA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digA, digB);
}

interface SignedPayload extends AuthSession {
  exp: number;
}

/**
 * Issues a signed, expiring session token.
 * - For dev-local mode (NODE_ENV !== production)
 * - In production, ONLY for invite-verified learners or Secret-Manager-authenticated teachers
 *   (NEVER unauthenticated, NEVER client-role-trusted).
 */
export function issueSignedSessionToken(
  payload: Omit<AuthSession, "provider">,
  provider: AuthSession["provider"],
  ttlSeconds = 4 * 3600
): string {
  const full: SignedPayload = {
    ...payload,
    provider,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
  const prefix = provider === "dev-local" ? "vsl_" : "vsp_";
  return `${prefix}${body}.${sig}`;
}

/** Backward-compatible helper strictly gated by allowDevAuth. */
export function issueLocalSessionToken(payload: Omit<AuthSession, "provider">): string {
  if (!config.allowDevAuth) {
    throw new Error("Local dev authentication is disabled in this environment.");
  }
  return issueSignedSessionToken(payload, "dev-local", 4 * 3600);
}

export function verifySignedTokenSync(raw: string): AuthSession | null {
  const isDev = raw.startsWith("vsl_");
  const isProdSigned = raw.startsWith("vsp_");
  if (!isDev && !isProdSigned) return null;
  if (isDev && !config.allowDevAuth) return null;
  if (isTokenRevoked(raw)) return null;

  const rest = raw.slice(4);
  const dot = rest.indexOf(".");
  if (dot === -1) return null;
  const body = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  const expected = crypto.createHmac("sha256", SIGNING_SECRET).update(body).digest("base64url");
  if (!timingSafeEqualStr(sig, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedPayload;
    if (!parsed.uid || (parsed.role !== "teacher" && parsed.role !== "learner")) return null;
    if (!Number.isFinite(parsed.exp) || Date.now() / 1000 > parsed.exp) return null;
    if (parsed.role === "teacher" && !isAllowedTeacherEmail(parsed.email ?? "")) return null;
    return {
      uid: parsed.uid,
      role: parsed.role,
      displayName: parsed.displayName,
      email: parsed.email,
      provider: parsed.provider,
    };
  } catch {
    return null;
  }
}

/**
 * Synchronous token check used in unit tests & local dev paths.
 * Production routes use async verifyAuthTokenAsync() which also validates Firebase ID tokens.
 */
export function verifyAuthToken(token: string | undefined): AuthSession | null {
  if (!token) return null;
  const cleaned = token.startsWith("Bearer ") ? token.slice(7).trim() : token.trim();
  if (!cleaned) return null;
  return verifySignedTokenSync(cleaned);
}

export async function verifyAuthTokenAsync(token: string | undefined): Promise<AuthSession | null> {
  if (!token) return null;
  const cleaned = token.startsWith("Bearer ") ? token.slice(7).trim() : token.trim();
  if (!cleaned) return null;

  // 1. Check server-signed expiring token (vsl_ dev-only, vsp_ invite-verified/contingency)
  if (cleaned.startsWith("vsl_") || cleaned.startsWith("vsp_")) {
    return verifySignedTokenSync(cleaned);
  }

  // 2. Verify real Firebase Auth ID token via Admin SDK (with revocation check)
  if (config.useFirebaseAuth) {
    try {
      const decoded = await getAdminAuth().verifyIdToken(cleaned, true);
      const email = (decoded.email ?? "").toLowerCase();
      const isTeacher =
        decoded.firebase?.sign_in_provider === "google.com" &&
        decoded.email_verified === true &&
        Boolean(email) &&
        isAllowedTeacherEmail(email);

      return {
        uid: decoded.uid,
        role: isTeacher ? "teacher" : "learner",
        displayName:
          typeof decoded.name === "string" && decoded.name.trim()
            ? decoded.name.trim().slice(0, 60)
            : isTeacher
              ? "Educator"
              : "Learner",
        email: email || undefined,
        provider: "firebase",
      };
    } catch {
      return null;
    }
  }

  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const session = await verifyAuthTokenAsync(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: "Authentication required or token expired." });
    return;
  }
  req.auth = session;
  next();
}

export function requireRole(role: Role) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (req.auth.role !== role) {
      res.status(403).json({ error: `Forbidden: ${role} role required.` });
      return;
    }
    next();
  };
}

export function isAllowedTeacherEmail(email: string): boolean {
  return config.allowedTeacherEmails.includes(email.trim().toLowerCase());
}

/** Simple sliding-window rate limiter keyed by IP or UID with bounded memory eviction. */
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  const MAX_KEYS = 2000;
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.auth?.uid ?? req.ip ?? "anon";
    const now = Date.now();
    // Periodic eviction when map grows
    if (hits.size > MAX_KEYS) {
      for (const [k, ts] of hits.entries()) {
        if (ts.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      if (hits.size > MAX_KEYS) {
        const oldest = hits.keys().next().value;
        if (oldest !== undefined) hits.delete(oldest);
      }
    }
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= maxRequests) {
      res.status(429).json({ error: "Rate limit exceeded. Please wait briefly." });
      return;
    }
    list.push(now);
    hits.set(key, list);
    next();
  };
}

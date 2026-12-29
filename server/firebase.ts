import { getApps, initializeApp, applicationDefault, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { config } from "./config.js";

let appInstance: App | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

/**
 * Initializes Firebase Admin SDK using Application Default Credentials (ADC)
 * or Cloud Run attached runtime service account — NEVER reads service-account JSON from repo.
 */
export function getFirebaseAdminApp(): App {
  if (appInstance) return appInstance;
  const existing = getApps();
  if (existing.length > 0) {
    appInstance = existing[0]!;
    return appInstance;
  }
  appInstance = initializeApp({
    credential: applicationDefault(),
    projectId: config.gcpProject,
  });
  return appInstance;
}

export function getAdminAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseAdminApp());
  }
  return authInstance;
}

export function getFirestoreDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseAdminApp());
    // Ignore undefined optional properties on clean partial documents
    dbInstance.settings({ ignoreUndefinedProperties: true });
  }
  return dbInstance;
}

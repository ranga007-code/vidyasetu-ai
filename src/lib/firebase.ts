import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  signOut,
  type Auth,
} from "firebase/auth";

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

const clientConfig: FirebaseClientConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? "",
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(clientConfig.apiKey && clientConfig.authDomain && clientConfig.projectId);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

function getClientAuth(): Auth {
  if (!isFirebaseClientConfigured()) {
    throw new Error("Firebase client configuration is not set.");
  }
  if (!app) {
    app = getApps().length > 0 ? getApps()[0]! : initializeApp(clientConfig);
  }
  if (!auth) {
    auth = getAuth(app);
  }
  return auth;
}

export async function signInTeacherWithGoogle(): Promise<{ idToken: string; email: string; displayName: string }> {
  const clientAuth = getClientAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(clientAuth, provider);
  const idToken = await cred.user.getIdToken(true);
  return {
    idToken,
    email: cred.user.email ?? "",
    displayName: cred.user.displayName ?? "Educator",
  };
}

export async function signInLearnerAnonymously(): Promise<{ idToken: string; uid: string }> {
  const clientAuth = getClientAuth();
  const cred = await signInAnonymously(clientAuth);
  const idToken = await cred.user.getIdToken(true);
  return { idToken, uid: cred.user.uid };
}

export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseClientConfigured()) return;
  try {
    await signOut(getClientAuth());
  } catch {
    // ignore sign-out errors
  }
}

import { GoogleGenAI } from "@google/genai";
import { config } from "../config.js";

let v1Client: GoogleGenAI | null = null;
let v1BetaClient: GoogleGenAI | null = null;

/**
 * Dual-client singleton pattern (DEC-001):
 * - v1 default client: gemini-4-hydrogen Interactions API (stable)
 * - v1beta client: gemini-4-live-translate BidiGenerateContent WebSocket
 */
export function getHydrogenClient(): GoogleGenAI {
  if (!config.geminiApiKey) {
    throw Object.assign(new Error("GEMINI_API_KEY is not configured on the server."), { status: 503 });
  }
  if (!v1Client) {
    v1Client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return v1Client;
}

export function getLiveTranslateClient(): GoogleGenAI {
  if (!config.geminiApiKey) {
    throw Object.assign(new Error("GEMINI_API_KEY is not configured on the server."), { status: 503 });
  }
  if (!v1BetaClient) {
    v1BetaClient = new GoogleGenAI({
      apiKey: config.geminiApiKey,
      httpOptions: { apiVersion: "v1beta" },
    });
  }
  return v1BetaClient;
}

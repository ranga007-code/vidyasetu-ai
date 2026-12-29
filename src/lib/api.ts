import type {
  ActivePointer,
  AssessmentPhase,
  AssessmentTally,
  AuthSession,
  ClassroomStatePayload,
  ClassroomSummary,
  CorrectiveExplanation,
  InviteRecordView,
  LanguageCode,
  LessonMaterialMeta,
  LocalizedExplanation,
  MatchedVerificationReport,
  OptionId,
  PublicAssessment,
  ServerAnswerKey,
} from "@shared/contracts";

const TOKEN_KEY = "vidyasetu_auth_token";
const SESSION_KEY = "vidyasetu_auth_session";

export function saveAuth(token: string, session: AuthSession): void {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function getAuthToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function getAuthSession(): AuthSession | null {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function clearAuth(): void {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers ?? {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  healthz: () =>
    request<{
      status: string;
      geminiConfigured: boolean;
      devAuthEnabled: boolean;
      firebaseAuthEnabled?: boolean;
      passphraseContingencyEnabled?: boolean;
    }>("/api/healthz"),

  devTeacherLogin: (email: string, displayName: string) =>
    request<{ token: string; session: AuthSession }>("/api/auth/dev-teacher", {
      method: "POST",
      body: JSON.stringify({ email, displayName }),
    }),

  firebaseTeacherLogin: (idToken: string) =>
    request<{ token: string; session: AuthSession }>("/api/auth/firebase-teacher", {
      method: "POST",
      body: JSON.stringify({ idToken }),
    }),

  logout: () =>
    request<{ ok: boolean; revoked: boolean }>("/api/auth/logout", {
      method: "POST",
    }),

  passphraseTeacherLogin: (email: string, displayName: string, passphrase: string) =>
    request<{ token: string; session: AuthSession }>("/api/auth/teacher-passphrase", {
      method: "POST",
      body: JSON.stringify({ email, displayName, passphrase }),
    }),

  listClassrooms: () => request<{ classrooms: ClassroomSummary[] }>("/api/classrooms"),

  createClassroom: (title: string, subject: string) =>
    request<ClassroomSummary>("/api/classrooms", {
      method: "POST",
      body: JSON.stringify({ title, subject }),
    }),

  closeClassroom: (classroomId: string) =>
    request<ClassroomSummary>(`/api/classrooms/${classroomId}/close`, { method: "POST" }),

  getClassroomPreview: (classroomId: string) =>
    request<{ classroomId: string; title: string; subject: string; status: string }>(
      `/api/classrooms/${classroomId}/preview`
    ),

  createInvite: (classroomId: string, expiresInMinutes = 60, maxUses = 25) =>
    request<{ invite: InviteRecordView; rawToken: string }>(`/api/classrooms/${classroomId}/invites`, {
      method: "POST",
      body: JSON.stringify({ expiresInMinutes, maxUses }),
    }),

  listInvites: (classroomId: string) =>
    request<{ invites: InviteRecordView[] }>(`/api/classrooms/${classroomId}/invites`),

  revokeInvite: (classroomId: string, inviteId: string) =>
    request<{ invite: InviteRecordView }>(`/api/classrooms/${classroomId}/invites/${inviteId}/revoke`, {
      method: "POST",
    }),

  joinClassroom: (
    classroomId: string,
    payload: {
      inviteToken: string;
      displayName: string;
      preferredLang: LanguageCode;
      captionsOnly: boolean;
      consentAccepted: boolean;
    }
  ) =>
    request<{ token: string; session: AuthSession }>(`/api/classrooms/${classroomId}/join`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getState: (classroomId: string) =>
    request<ClassroomStatePayload>(`/api/classrooms/${classroomId}/state`),

  updatePointer: (classroomId: string, materialId: string | null, pageNumber: number) =>
    request<{ pointer: ActivePointer }>(`/api/classrooms/${classroomId}/pointer`, {
      method: "POST",
      body: JSON.stringify({ materialId, pageNumber }),
    }),

  updatePreference: (classroomId: string, preferredLang: LanguageCode, captionsOnly: boolean) =>
    request(`/api/classrooms/${classroomId}/preference`, {
      method: "POST",
      body: JSON.stringify({ preferredLang, captionsOnly }),
    }),

  uploadMaterial: (classroomId: string, file: File, title: string, selectedPages: string) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", title);
    fd.append("selectedPages", selectedPages);
    return request<{ material: LessonMaterialMeta }>(`/api/classrooms/${classroomId}/materials/upload`, {
      method: "POST",
      body: fd,
    });
  },

  addTextMaterial: (classroomId: string, title: string, content: string) =>
    request<{ material: LessonMaterialMeta }>(`/api/classrooms/${classroomId}/materials/text`, {
      method: "POST",
      body: JSON.stringify({ title, content }),
    }),

  generateExplanation: (classroomId: string, materialId: string) =>
    request<{ explanation: LocalizedExplanation }>(
      `/api/classrooms/${classroomId}/materials/${materialId}/explain`,
      { method: "POST" }
    ),

  updateExplanationStatus: (
    classroomId: string,
    explanationId: string,
    status: "APPROVED" | "PUBLISHED",
    editedText?: { en: string; ta: string; hi: string }
  ) =>
    request<{ explanation: LocalizedExplanation }>(
      `/api/classrooms/${classroomId}/explanations/${explanationId}/status`,
      { method: "POST", body: JSON.stringify({ status, editedText }) }
    ),

  generateAssessment: (
    classroomId: string,
    payload: {
      materialId: string;
      phase: AssessmentPhase;
      conceptTag?: string;
      priorAssessmentId?: string;
      priorQuestionId?: string;
      priorStemEn?: string;
      observedMisconception?: string;
    }
  ) =>
    request<{ assessment: PublicAssessment; answerKey: ServerAnswerKey }>(
      `/api/classrooms/${classroomId}/assessments/generate`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  updateAssessmentStatus: (classroomId: string, assessmentId: string, status: "APPROVED" | "PUBLISHED") =>
    request<{ assessment: PublicAssessment }>(
      `/api/classrooms/${classroomId}/assessments/${assessmentId}/status`,
      { method: "POST", body: JSON.stringify({ status }) }
    ),

  submitAnswer: (classroomId: string, assessmentId: string, questionId: string, selectedOptionId: OptionId) =>
    request<{ attempt: { assessmentId: string; selectedOptionId: OptionId; submittedAt: string } }>(
      `/api/classrooms/${classroomId}/assessments/${assessmentId}/submit`,
      { method: "POST", body: JSON.stringify({ questionId, selectedOptionId }) }
    ),

  generateCorrection: (classroomId: string, assessmentId: string) =>
    request<{ correction: CorrectiveExplanation; tally: AssessmentTally }>(
      `/api/classrooms/${classroomId}/assessments/${assessmentId}/correction`,
      { method: "POST" }
    ),

  updateCorrectionStatus: (
    classroomId: string,
    correctionId: string,
    status: "APPROVED" | "PUBLISHED",
    editedText?: { en: string; ta: string; hi: string }
  ) =>
    request<{ correction: CorrectiveExplanation }>(
      `/api/classrooms/${classroomId}/corrections/${correctionId}/status`,
      { method: "POST", body: JSON.stringify({ status, editedText }) }
    ),

  getVerification: (classroomId: string) =>
    request<{ reports: MatchedVerificationReport[] }>(`/api/classrooms/${classroomId}/verification`),
};

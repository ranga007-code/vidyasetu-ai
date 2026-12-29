/** New links use fragments: browsers do not send URL fragments to the HTTP server. */
export function buildInviteLink(origin: string, classroomId: string, token: string): string {
  const url = new URL(`/join/${encodeURIComponent(classroomId)}`, origin);
  url.hash = new URLSearchParams({ token }).toString();
  return url.href;
}

/** Read both new fragment links and legacy query links; never persist the invite token. */
export function readInviteLink(href: string): { classroomId: string; token?: string; cleanPath: string } | null {
  const url = new URL(href);
  const match = url.pathname.match(/^\/join\/([^/]+)$/);
  if (!match) return null;
  let classroomId: string;
  try { classroomId = decodeURIComponent(match[1]); } catch { return null; }
  const fragment = new URLSearchParams(url.hash.slice(1));
  const token = fragment.get("token") ?? url.searchParams.get("token") ?? undefined;
  const hasFragmentToken = fragment.has("token");
  url.searchParams.delete("token");
  if (hasFragmentToken) {
    fragment.delete("token");
    url.hash = fragment.toString();
  }
  return { classroomId, token, cleanPath: url.pathname + url.search + url.hash };
}

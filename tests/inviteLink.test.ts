import { describe, expect, it } from "vitest";
import { buildInviteLink, readInviteLink } from "../src/lib/inviteLink";

describe("Invite URL privacy", () => {
  it("uses a browser fragment rather than a server-visible query", () => {
    const href = buildInviteLink("https://example.org", "class-demo", "sample token+&");
    expect(new URL(href).search).toBe("");
    expect(readInviteLink(href)).toEqual({ classroomId: "class-demo", token: "sample token+&", cleanPath: "/join/class-demo" });
  });
  it("continues to read legacy links and scrubs both token locations", () => {
    expect(readInviteLink("https://example.org/join/a?token=legacy&lang=hi#token=new")).toEqual({ classroomId: "a", token: "new", cleanPath: "/join/a?lang=hi" });
    expect(readInviteLink("https://example.org/join/a?token=legacy")).toEqual({ classroomId: "a", token: "legacy", cleanPath: "/join/a" });
  });
  it("handles empty, malformed and non-join routes", () => {
    expect(readInviteLink("https://example.org/join/a")).toEqual({ classroomId: "a", token: undefined, cleanPath: "/join/a" });
    expect(readInviteLink("https://example.org/join/%ZZ")).toBeNull();
    expect(readInviteLink("https://example.org/demo?token=sample")).toBeNull();
  });
});

import { useEffect, useState } from "react";
import { readInviteLink } from "./lib/inviteLink";
import { HomePage } from "./pages/HomePage";
import { TeacherStudio } from "./pages/TeacherStudio";
import { LearnerView } from "./pages/LearnerView";
import { DemoPage } from "./pages/DemoPage";
import { LiveSandboxPage } from "./pages/LiveSandboxPage";

function parseRoute() {
  const path = window.location.pathname;
  const invite = readInviteLink(window.location.href);
  if (invite) {
    return {
      page: "learn" as const,
      classroomId: invite.classroomId,
      token: invite.token,
    };
  }
  if (path.startsWith("/live-demo")) return { page: "live-demo" as const };
  if (path.startsWith("/demo")) return { page: "demo" as const };
  if (path.startsWith("/teacher")) return { page: "teacher" as const };
  if (path.startsWith("/learn")) return { page: "learn" as const };
  return { page: "home" as const };
}

/** Replace the current entry only after the invite has been captured in React memory. */
function scrubInviteFromHistory(): void {
  const invite = readInviteLink(window.location.href);
  if (!invite) return;
  const currentPath = window.location.pathname + window.location.search + window.location.hash;
  if (invite.cleanPath !== currentPath) window.history.replaceState(window.history.state, "", invite.cleanPath);
}

export function App() {
  const [route, setRoute] = useState(parseRoute);

  useEffect(() => {
    scrubInviteFromHistory();
    const onPop = () => {
      const next = parseRoute();
      setRoute(next);
      scrubInviteFromHistory();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (to: string) => {
    window.history.pushState({}, "", to);
    const next = parseRoute();
    setRoute(next);
    scrubInviteFromHistory();
    window.scrollTo(0, 0);
  };

  if (route.page === "live-demo") return <LiveSandboxPage onNavigate={navigate} />;
  if (route.page === "demo") return <DemoPage onNavigate={navigate} />;
  if (route.page === "teacher") return <TeacherStudio onNavigate={navigate} />;
  if (route.page === "learn") {
    return (
      <LearnerView
        initialClassroomId={route.classroomId}
        initialToken={route.token}
        onInviteConsumed={() => setRoute((current) => current.page === "learn" ? { ...current, token: undefined } : current)}
        onNavigate={navigate}
      />
    );
  }
  return <HomePage onNavigate={navigate} />;
}

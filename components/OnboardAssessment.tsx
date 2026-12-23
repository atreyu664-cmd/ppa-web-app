"use client";

import { useEffect, useState } from "react";
import PpaApp from "@/components/PpaApp";

/**
 * The positioning assessment, shown inside the onboarding portal.
 * It first asks the server to tie the assessment's saved progress to this client, then loads the assessment itself.
 */
export default function OnboardAssessment({ token }: { token: string }) {
  const [ready, setReady] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const portalHref = `/onboard/${token}`;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/onboard/step", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, step: "assessment" }),
        });
        const json = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(json.error || "Unable to open the assessment.");
          return;
        }
        setAccessCode(json.accessCode || "");
        setDone(Boolean(json.client?.steps?.assessment?.done));
        setReady(true);
      } catch {
        if (!cancelled) setError("Unable to open the assessment. Check your connection and refresh the page.");
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  // The server ticks the step once the finished Blueprint is saved. Check for it while this page is open.
  useEffect(() => {
    if (!ready || done) return;
    const check = async () => {
      try {
        const response = await fetch(`/api/onboard/client?token=${encodeURIComponent(token)}`, { cache: "no-store" });
        if (!response.ok) return;
        const json = await response.json();
        if (json.client?.steps?.assessment?.done) setDone(true);
      } catch {
        // Try again on the next pass.
      }
    };
    const timer = window.setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [ready, done, token]);

  if (error) {
    return (
      <main className="app-shell">
        <div className="ob-center">
          <h1>We couldn&apos;t open the assessment.</h1>
          <p>{error}</p>
          <p><a href={portalHref}>Back to your onboarding steps</a></p>
        </div>
      </main>
    );
  }

  if (!ready) {
    return <main className="app-shell"><div className="ob-center"><p>Opening your assessment…</p></div></main>;
  }

  return (
    <>
      <div className="ob-return">
        <a href={portalHref}>← Back to your onboarding steps</a>
        <span>{done ? "Your Blueprint is in." : "Your answers save as you go."}</span>
      </div>
      <PpaApp storageKey={`ppa-web-session-v3:${token}`} initialAccessCode={accessCode} />
      {done && (
        <>
          <div className="ob-next-space" />
          <div className="ob-next" role="status">
            <p>Your Blueprint is in. One short step left before you book your kickoff call.</p>
            <a className="primary-button" href={portalHref} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Continue to the next step</a>
          </div>
        </>
      )}
    </>
  );
}

/* eslint-disable @next/next/no-img-element */

/** Shown when someone opens the onboarding address without their personal link. */
export default function OnboardHome() {
  return (
    <>
      <header className="topbar">
        <a className="sv-brand" href="https://strategicvisibility.net" target="_blank" rel="noreferrer">
          <img src="/strategic-visibility-logo.png" alt="Strategic Visibility" />
        </a>
      </header>
      <main className="ob-center">
        <h1 style={{ color: "var(--navy)" }}>Client onboarding</h1>
        <p>Your portal opens from the personal link in your welcome email. Use that link and it picks up where you left off.</p>
        <p>Can&apos;t find the email? Reply to any message from us and we&apos;ll send the link again.</p>
      </main>
    </>
  );
}

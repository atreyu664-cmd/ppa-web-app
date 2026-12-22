"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { BUSINESS_TYPES, STEP_IDS, STEP_LABELS, type PublicClient, type StepId } from "@/lib/onboardTypes";

type FactsForm = {
  legalName: string;
  businessType: string;
  ein: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  contactName: string;
  title: string;
  businessEmail: string;
  businessPhone: string;
  cellPhone: string;
  adApprover: string;
  targetAreas: string;
  avoidAreas: string;
  licensed: boolean;
  insured: boolean;
  bonded: boolean;
  licenseNumber: string;
};

const READY_ITEMS = [
  "A computer to join from. A phone makes the access steps much harder.",
  "The login for the Facebook account that manages your business page.",
  "The login for the Google account tied to your Google Ads and Business Profile.",
  "The login for your website, wherever it's hosted.",
  "The card you want ad spend billed to, plus a backup card.",
];

function blankFacts(client: PublicClient): FactsForm {
  const f = client.facts;
  return {
    legalName: f?.legalName ?? "",
    businessType: f?.businessType ?? "",
    ein: "",
    street: f?.street ?? "",
    city: f?.city ?? "",
    state: f?.state ?? "",
    zip: f?.zip ?? "",
    contactName: f?.contactName ?? client.contactName ?? "",
    title: f?.title ?? "",
    businessEmail: f?.businessEmail ?? client.email ?? "",
    businessPhone: f?.businessPhone ?? "",
    cellPhone: f?.cellPhone ?? "",
    adApprover: f?.adApprover ?? "",
    targetAreas: f?.targetAreas ?? "",
    avoidAreas: f?.avoidAreas ?? "",
    licensed: f?.licensed ?? false,
    insured: f?.insured ?? false,
    bonded: f?.bonded ?? false,
    licenseNumber: f?.licenseNumber ?? "",
  };
}

function firstOpenStep(client: PublicClient): StepId | "finished" {
  return STEP_IDS.find((id) => !client.steps[id].done) ?? "finished";
}

export default function OnboardApp({ token }: { token: string }) {
  const [client, setClient] = useState<PublicClient | null>(null);
  const [calendarUrl, setCalendarUrl] = useState<string | null>(null);
  const [view, setView] = useState<StepId | "finished">("welcome");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FactsForm | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [accessCode, setAccessCode] = useState<string | null>(null);
  const [assessmentReady, setAssessmentReady] = useState(false);

  const load = useCallback(async (moveToOpenStep: boolean) => {
    try {
      const response = await fetch(`/api/onboard/client?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) {
        setLoadError(json.error || "Unable to load your portal.");
        return;
      }
      setClient(json.client);
      setCalendarUrl(json.calendarUrl || null);
      setForm((current) => current ?? blankFacts(json.client));
      if (moveToOpenStep) setView(firstOpenStep(json.client));
    } catch {
      setLoadError("Unable to load your portal. Check your connection and refresh the page.");
    }
  }, [token]);

  useEffect(() => {
    void load(true);
  }, [load]);

  // A booking made in the calendar is recorded by the CRM, so check for it when the client comes back to the tab.
  useEffect(() => {
    const onFocus = () => void load(false);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const doneCount = useMemo(() => (client ? STEP_IDS.filter((id) => client.steps[id].done).length : 0), [client]);
  const percent = Math.round((doneCount / STEP_IDS.length) * 100);

  async function completeStep(step: StepId, data?: unknown) {
    setSaving(true);
    setError("");
    setMissing([]);
    try {
      const response = await fetch("/api/onboard/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, step, data }),
      });
      const json = await response.json();
      if (!response.ok) {
        setError(json.error || "Unable to save that step.");
        if (Array.isArray(json.missing)) setMissing(json.missing);
        return null;
      }
      setClient(json.client);
      return json as { client: PublicClient; assessmentUrl?: string; accessCode?: string | null };
    } catch {
      setError("Unable to save that step. Check your connection and try again.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function finish(step: StepId, data?: unknown) {
    const result = await completeStep(step, data);
    if (result) {
      setView(firstOpenStep(result.client));
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function openAssessment() {
    const result = await completeStep("assessment");
    if (!result) return;
    if (result.accessCode) {
      setAccessCode(result.accessCode);
      setAssessmentReady(true);
    } else {
      window.location.href = result.assessmentUrl || "/";
    }
  }

  function submitFacts(event: FormEvent) {
    event.preventDefault();
    if (form) void finish("facts", form);
  }

  if (loadError) {
    return (
      <main className="app-shell">
        <Header />
        <div className="ob-center">
          <h1>We couldn&apos;t open this portal.</h1>
          <p>{loadError}</p>
          <p className="ob-note">If you got this link from us, reply to the email it came in and we&apos;ll send a fresh one.</p>
        </div>
      </main>
    );
  }

  if (!client || !form) {
    return (
      <main className="app-shell">
        <Header />
        <div className="ob-center"><p>Loading your portal…</p></div>
      </main>
    );
  }

  const firstName = client.contactName.split(" ")[0] || "there";
  const openStep = firstOpenStep(client);
  const field = (name: keyof FactsForm) => (missing.includes(name) ? "ob-field invalid" : "ob-field");
  const set = <K extends keyof FactsForm>(name: K, value: FactsForm[K]) => setForm({ ...form, [name]: value });

  return (
    <main className="app-shell">
      <Header />
      <div className="ob-layout">
        <aside className="progress-panel" aria-label="Onboarding progress">
          <div className="progress-number">{percent}%</div>
          <div className="progress-track"><span style={{ width: `${percent}%` }} /></div>
          <ol className="ob-steps">
            {STEP_IDS.map((id, i) => {
              const done = client.steps[id].done;
              const reachable = done || id === openStep;
              return (
                <li key={id} className={done ? "done" : id === view ? "active" : ""}>
                  <button type="button" disabled={!reachable} onClick={() => setView(id)} aria-current={id === view ? "step" : undefined}>
                    <span>{done ? "✓" : i + 1}</span>{STEP_LABELS[id]}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="ob-launch">Your launch date depends on how quickly these get done. Your progress saves as you go, and this same link brings you back.</p>
        </aside>

        <section className="ob-card">
          {view === "welcome" && (
            <>
              <div className="ob-kicker">{client.company}</div>
              <h1>Welcome, {firstName}.</h1>
              <p>This is your onboarding portal. Everything we need from you to get started is here, in order, in one place.</p>
              <h2>What happens here</h2>
              <ol>
                <li><b>Business facts.</b> The admin details we can&apos;t look up ourselves. About 10 minutes.</li>
                <li><b>Get ready.</b> A short list of what to have on hand for our call.</li>
                <li><b>Book your kickoff call.</b> 30 minutes. We sort out every login and access together, so you&apos;re never left digging through settings alone.</li>
                <li><b>Positioning assessment.</b> A guided conversation about your business, 30 to 45 minutes. Everything we write for you comes out of it.</li>
              </ol>
              <p>Start with the business facts. The sooner those are in, the sooner we can set up your accounts.</p>
              <div className="ob-actions">
                <button className="primary-button large" type="button" disabled={saving} onClick={() => void finish("welcome")}>
                  {client.steps.welcome.done ? "Continue" : "Let's start"}
                </button>
              </div>
            </>
          )}

          {view === "facts" && (
            <form onSubmit={submitFacts} noValidate>
              <div className="ob-kicker">Step 2 of 5</div>
              <h1>Business facts</h1>
              <p>These are the details we can&apos;t look up ourselves. We use them to build your CRM account and to get your business phone number approved for texting, which takes the phone carriers a few days.</p>
              <div className="ob-form">
                <div className={`${field("legalName")} wide`}>
                  <label htmlFor="legalName">Legal business name</label>
                  <input id="legalName" value={form.legalName} onChange={(e) => set("legalName", e.target.value)} autoComplete="organization" />
                  <small>Exactly as it appears on your IRS letter. A mismatch gets the phone registration rejected.</small>
                </div>
                <div className={field("businessType")}>
                  <label htmlFor="businessType">Business type</label>
                  <select id="businessType" value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
                    <option value="">Choose one</option>
                    {BUSINESS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className={field("ein")}>
                  <label htmlFor="ein">EIN</label>
                  <input id="ein" inputMode="numeric" value={form.ein} onChange={(e) => set("ein", e.target.value)} placeholder={client.facts ? `On file, ending ${client.facts.einLast4}` : "9 digits"} autoComplete="off" />
                  <small>{client.facts ? "Leave blank to keep the one on file." : "Your 9-digit business tax ID."}</small>
                </div>
                <div className={`${field("street")} wide`}>
                  <label htmlFor="street">Business street address</label>
                  <input id="street" value={form.street} onChange={(e) => set("street", e.target.value)} autoComplete="street-address" />
                </div>
                <div className={field("city")}>
                  <label htmlFor="city">City</label>
                  <input id="city" value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" />
                </div>
                <div className={field("state")}>
                  <label htmlFor="state">State</label>
                  <input id="state" value={form.state} onChange={(e) => set("state", e.target.value)} autoComplete="address-level1" />
                </div>
                <div className={field("zip")}>
                  <label htmlFor="zip">ZIP code</label>
                  <input id="zip" inputMode="numeric" value={form.zip} onChange={(e) => set("zip", e.target.value)} autoComplete="postal-code" />
                </div>
                <div className={`${field("contactName")} row-start`}>
                  <label htmlFor="contactName">Your name</label>
                  <input id="contactName" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} autoComplete="name" />
                </div>
                <div className={field("title")}>
                  <label htmlFor="title">Your title</label>
                  <input id="title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Owner, President, General Manager" autoComplete="organization-title" />
                </div>
                <div className={field("businessEmail")}>
                  <label htmlFor="businessEmail">Business email</label>
                  <input id="businessEmail" type="email" value={form.businessEmail} onChange={(e) => set("businessEmail", e.target.value)} autoComplete="email" />
                </div>
                <div className={field("businessPhone")}>
                  <label htmlFor="businessPhone">Business phone</label>
                  <input id="businessPhone" type="tel" value={form.businessPhone} onChange={(e) => set("businessPhone", e.target.value)} autoComplete="tel" />
                </div>
                <div className={field("cellPhone")}>
                  <label htmlFor="cellPhone">Your cell phone</label>
                  <input id="cellPhone" type="tel" value={form.cellPhone} onChange={(e) => set("cellPhone", e.target.value)} />
                  <small>Where new-lead alerts and texts from us should reach you.</small>
                </div>
                <div className={`${field("adApprover")} wide`}>
                  <label htmlFor="adApprover">Who approves your ads, if it isn&apos;t you?</label>
                  <input id="adApprover" value={form.adApprover} onChange={(e) => set("adApprover", e.target.value)} placeholder="Name and cell phone. Leave blank if it's you." />
                </div>
                <div className={`${field("targetAreas")} wide`}>
                  <label htmlFor="targetAreas">Where do you want work from?</label>
                  <textarea id="targetAreas" value={form.targetAreas} onChange={(e) => set("targetAreas", e.target.value)} placeholder="Cities, counties or ZIP codes" />
                </div>
                <div className={`${field("avoidAreas")} wide`}>
                  <label htmlFor="avoidAreas">Anywhere you don&apos;t want work from?</label>
                  <textarea id="avoidAreas" value={form.avoidAreas} onChange={(e) => set("avoidAreas", e.target.value)} placeholder="Leave blank if nowhere is off limits" />
                </div>
                <div className="ob-field wide">
                  <span className="ob-legend">Is your business:</span>
                  <div className="ob-checks">
                    <label className="ob-check"><input type="checkbox" checked={form.licensed} onChange={(e) => set("licensed", e.target.checked)} />Licensed</label>
                    <label className="ob-check"><input type="checkbox" checked={form.insured} onChange={(e) => set("insured", e.target.checked)} />Insured</label>
                    <label className="ob-check"><input type="checkbox" checked={form.bonded} onChange={(e) => set("bonded", e.target.checked)} />Bonded</label>
                  </div>
                </div>
                <div className={`${field("licenseNumber")} wide`}>
                  <label htmlFor="licenseNumber">License number</label>
                  <input id="licenseNumber" value={form.licenseNumber} onChange={(e) => set("licenseNumber", e.target.value)} placeholder="Leave blank if you don't have one" />
                </div>
              </div>
              {error && <div className="error-box" role="alert">{error}{missing.length > 0 && " The fields outlined in red need an answer."}</div>}
              <div className="ob-actions">
                <button className="primary-button large" type="submit" disabled={saving}>{saving ? "Saving…" : "Save and continue"}</button>
                <span className="ob-note">Don&apos;t enter passwords or card numbers here.</span>
              </div>
            </form>
          )}

          {view === "ready" && (
            <>
              <div className="ob-kicker">Step 3 of 5</div>
              <h1>Get ready for the kickoff call</h1>
              <p>On the call we get every login and access sorted together. It goes fast when these are within reach. Skip any that don&apos;t apply to what you bought.</p>
              <ul className="ob-checklist" style={{ listStyle: "none", paddingLeft: 0 }}>
                {READY_ITEMS.map((item) => <li key={item} className="ob-check"><span aria-hidden="true">•</span><span>{item}</span></li>)}
              </ul>
              <p>You don&apos;t send us any passwords. You log in on your own screen and grant us access while we walk you through it.</p>
              {error && <div className="error-box" role="alert">{error}</div>}
              <div className="ob-actions">
                <button className="primary-button large" type="button" disabled={saving} onClick={() => void finish("ready")}>
                  {client.steps.ready.done ? "Continue" : "Got it. Book my call"}
                </button>
              </div>
            </>
          )}

          {view === "kickoff" && (
            <>
              <div className="ob-kicker">Step 4 of 5</div>
              <h1>Book your kickoff call</h1>
              {client.steps.kickoff.done ? (
                <>
                  <p className="ob-done">✓ Your kickoff call is booked.</p>
                  <p style={{ marginTop: 16 }}>The time and the meeting link are in your confirmation email. Join from a computer.</p>
                  <div className="ob-actions">
                    <button className="primary-button large" type="button" onClick={() => setView("assessment")}>Continue to the assessment</button>
                  </div>
                </>
              ) : (
                <>
                  <p>Pick a 30-minute slot. The sooner it&apos;s on the calendar, the sooner you launch.</p>
                  {calendarUrl ? (
                    <iframe className="ob-calendar" src={calendarUrl} title="Book your kickoff call" />
                  ) : (
                    <p className="ob-note">The booking calendar isn&apos;t connected yet. We&apos;ll email you a link to book.</p>
                  )}
                  {error && <div className="error-box" role="alert">{error}</div>}
                  <div className="ob-actions">
                    <button className="primary-button large" type="button" disabled={saving} onClick={() => void finish("kickoff")}>I&apos;ve booked my call</button>
                    <span className="ob-note">Press this once your booking is confirmed.</span>
                  </div>
                </>
              )}
            </>
          )}

          {view === "assessment" && (
            <>
              <div className="ob-kicker">Step 5 of 5</div>
              <h1>Your positioning assessment</h1>
              {client.steps.assessment.done ? (
                <>
                  <p className="ob-done">✓ Your Blueprint is in.</p>
                  <p style={{ marginTop: 16 }}>We&apos;re turning it into your campaign plan. Nothing else is needed from you here.</p>
                </>
              ) : (
                <>
                  <p>This is the big one. It&apos;s a guided conversation about your business, your best customers and why they hire you over the other guy. Everything we write for you comes out of it, so nothing gets built until it&apos;s done.</p>
                  <ul>
                    <li>30 to 45 minutes, one question at a time.</li>
                    <li>It saves as you go. Stop any time and come back through this portal.</li>
                    <li>Answer the way you&apos;d talk on the phone. Your exact words are what we build from.</li>
                  </ul>
                  <p>You can do it before or after our kickoff call.</p>
                  {assessmentReady && accessCode && (
                    <p>Your access code: <span className="ob-code">{accessCode}</span></p>
                  )}
                  {error && <div className="error-box" role="alert">{error}</div>}
                  <div className="ob-actions">
                    {assessmentReady ? (
                      <a className="primary-button large" href="/" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Open the assessment</a>
                    ) : (
                      <button className="primary-button large" type="button" disabled={saving} onClick={() => void openAssessment()}>{saving ? "Opening…" : "Start the assessment"}</button>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {view === "finished" && (
            <>
              <div className="ob-kicker">{client.company}</div>
              <h1>That&apos;s everything, {firstName}.</h1>
              <p className="ob-done">✓ All five steps are done.</p>
              <p style={{ marginTop: 16 }}>We&apos;re building your campaign plan now. You&apos;ll go through the ads with us before anything goes live.</p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Header() {
  return (
    <header className="topbar">
      <a className="sv-brand" href="https://strategicvisibility.net" target="_blank" rel="noreferrer">
        <img src="/strategic-visibility-logo.png" alt="Strategic Visibility" />
      </a>
    </header>
  );
}

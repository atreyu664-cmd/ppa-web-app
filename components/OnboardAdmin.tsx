"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { STEP_IDS, STEP_LABELS, type ClientRecord } from "@/lib/onboardTypes";

const SHORT: Record<(typeof STEP_IDS)[number], string> = {
  facts: "Details",
  assessment: "Assessment",
  ready: "Ready",
  kickoff: "Kickoff"
};

type AdminClient = ClientRecord & { url: string };

const KEY_STORAGE = "sv-onboard-admin-key";

function daysSince(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

function currentStep(client: AdminClient) {
  const open = STEP_IDS.find((id) => !client.steps[id].done);
  return open ? STEP_LABELS[open] : "Finished";
}

export default function OnboardAdmin() {
  const [key, setKey] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [clients, setClients] = useState<AdminClient[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [draft, setDraft] = useState({ company: "", contactName: "", email: "", ghlContactId: "" });
  const [created, setCreated] = useState<string | null>(null);
  const [createdNote, setCreatedNote] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async (adminKey: string) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/onboard/admin", { headers: { "x-onboard-key": adminKey }, cache: "no-store" });
      const json = await response.json();
      if (!response.ok) {
        setAuthorized(false);
        setError(json.error || "Unable to load clients.");
        return;
      }
      setClients(json.clients);
      setAuthorized(true);
      try { sessionStorage.setItem(KEY_STORAGE, adminKey); } catch { /* storage can be unavailable */ }
    } catch {
      setError("Unable to load clients. Check your connection.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let saved = "";
    try { saved = sessionStorage.getItem(KEY_STORAGE) || ""; } catch { /* ignore */ }
    if (saved) {
      setKey(saved);
      void load(saved);
    }
  }, [load]);

  function signIn(event: FormEvent) {
    event.preventDefault();
    void load(key);
  }

  async function createLink(event: FormEvent) {
    event.preventDefault();
    setError("");
    setCreated(null);
    const response = await fetch("/api/onboard/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-onboard-key": key },
      body: JSON.stringify(draft),
    });
    const json = await response.json();
    if (!response.ok) {
      setError(json.error || "Unable to create the link.");
      return;
    }
    setCreated(json.url);
    setCreatedNote(json.crm?.note || "");
    setDraft({ company: "", contactName: "", email: "", ghlContactId: "" });
    void load(key);
  }

  // Two presses: the first arms the button, the second removes the client.
  async function remove(token: string) {
    if (removing !== token) {
      setRemoving(token);
      return;
    }
    setRemoving(null);
    const response = await fetch("/api/onboard/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-onboard-key": key },
      body: JSON.stringify({ action: "remove", token }),
    });
    if (!response.ok) {
      const json = await response.json().catch(() => ({}));
      setError(json.error || "Unable to remove that client.");
      return;
    }
    setClients((current) => current.filter((c) => c.token !== token));
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setError("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  if (!authorized) {
    return (
      <main className="app-shell">
        <div className="ob-center">
          <h1>Onboarding: internal view</h1>
          <form onSubmit={signIn} className="access-box">
            <label htmlFor="adminKey">Admin key</label>
            <input id="adminKey" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            {error && <div className="error-box" role="alert">{error}</div>}
            <div className="ob-actions"><button className="primary-button" type="submit" disabled={!key || loading}>{loading ? "Checking…" : "Open"}</button></div>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <div className="ob-admin">
        <h1>Clients in onboarding</h1>
        <p className="ob-note">{clients.length} total. A step turns green when the client finishes it. Days in red mean no movement for 3 or more days.</p>

        <form className="ob-card" style={{ marginTop: 18 }} onSubmit={createLink}>
          <div className="ob-kicker">New client</div>
          <div className="ob-form">
            <div className="ob-field"><label htmlFor="c-company">Company</label><input id="c-company" value={draft.company} onChange={(e) => setDraft({ ...draft, company: e.target.value })} required /></div>
            <div className="ob-field"><label htmlFor="c-name">Contact name</label><input id="c-name" value={draft.contactName} onChange={(e) => setDraft({ ...draft, contactName: e.target.value })} required /></div>
            <div className="ob-field"><label htmlFor="c-email">Email</label><input id="c-email" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></div>
            <div className="ob-field"><label htmlFor="c-ghl">CRM contact ID</label><input id="c-ghl" value={draft.ghlContactId} onChange={(e) => setDraft({ ...draft, ghlContactId: e.target.value })} /><small>Optional. Lets the CRM match events to this client.</small></div>
          </div>
          {error && <div className="error-box" role="alert">{error}</div>}
          {created && <p className="ob-done" style={{ marginTop: 16 }}>Link created: {created}</p>}
          {created && createdNote && <p className="ob-note" style={{ marginTop: 8 }}>{createdNote}</p>}
          <div className="ob-actions"><button className="primary-button" type="submit">Create portal link</button></div>
        </form>

        <div className="ob-table-wrap">
          <table className="ob-table">
            <thead>
              <tr>
                <th>Client</th>
                {STEP_IDS.map((id) => <th key={id} title={STEP_LABELS[id]}>{SHORT[id]}</th>)}
                <th>Now on</th>
                <th>Last movement</th>
                <th>Link</th>
              </tr>
            </thead>
            <tbody>
              {clients.length === 0 && <tr><td colSpan={STEP_IDS.length + 4}>No clients yet.</td></tr>}
              {clients.map((c) => {
                const idle = daysSince(c.updatedAt);
                const finished = STEP_IDS.every((id) => c.steps[id].done);
                return (
                  <tr key={c.token}>
                    <td>
                      <strong>{c.company}</strong><br />{c.contactName}
                      {c.facts && <><br /><button className="ob-link" type="button" onClick={() => setOpen(open === c.token ? null : c.token)}>{open === c.token ? "Hide details" : "Show details"}</button></>}
                      <br /><button className="ob-link" type="button" onClick={() => void remove(c.token)} onBlur={() => setRemoving(null)}>{removing === c.token ? "Press again to remove from the portal" : "Remove"}</button>
                      {open === c.token && c.facts && (
                        <div className="ob-facts">{[
                          `Legal name: ${c.facts.legalName} (${c.facts.businessType})`,
                          `Industry: ${c.facts.industry || "not given"}`,
                          `EIN: ${c.facts.ein}`,
                          `Billing address: ${c.facts.street}, ${c.facts.city}, ${c.facts.state} ${c.facts.zip}`,
                          `Contact: ${c.facts.contactName}, ${c.facts.title}`,
                          `Email: ${c.facts.businessEmail}`,
                          `Business phone: ${c.facts.businessPhone}`,
                          `Cell: ${c.facts.cellPhone}`,
                          `Website: ${c.facts.website || "none given"}`,
                          `Facebook page: ${c.facts.facebookPage || "none given"}`,
                          `Wants work from: ${c.facts.targetAreas}`,
                          `Avoid: ${c.facts.avoidAreas || "nowhere"}`,
                          `Licensed: ${c.facts.licensed ? "yes" : "no"} · Insured: ${c.facts.insured ? "yes" : "no"} · Bonded: ${c.facts.bonded ? "yes" : "no"}`,
                          `License number: ${c.facts.licenseNumber || "none given"}`,
                          `CRM contact: ${c.ghlContactId ? (c.crm ? (c.crm.ok ? "details written" : `write failed (${c.crm.error})`) : "linked, nothing written yet") : "not linked"}`,
                          `Drive folder: ${c.drive?.folderId ? `created ${c.drive.readyAt?.slice(0, 10) ?? ""} https://drive.google.com/drive/folders/${c.drive.folderId}` : c.drive?.requestedAt ? "requested, waiting for the automation" : c.drive?.error ? `not requested (${c.drive.error})` : "not requested"}`,
                          `Project form: ${c.drive?.formId ? `https://docs.google.com/forms/d/${c.drive.formId}/edit` : "not created yet"}`,
                          `Team email: ${c.teamEmail ? (c.teamEmail.sent ? "sent" : `not sent (${c.teamEmail.error})`) : "not sent yet"}`,
                        ].join("\n")}</div>
                      )}
                    </td>
                    {STEP_IDS.map((id) => <td key={id}><span className={c.steps[id].done ? "ob-dot on" : "ob-dot"} title={c.steps[id].done ? `Done ${c.steps[id].at?.slice(0, 10) ?? ""}` : "Not done"} /></td>)}
                    <td>{currentStep(c)}</td>
                    <td className={!finished && idle >= 3 ? "ob-stale" : ""}>{idle === 0 ? "Today" : `${idle} day${idle === 1 ? "" : "s"} ago`}</td>
                    <td><button className="ob-link" type="button" onClick={() => void copy(c.url)}>{copied === c.url ? "Copied" : "Copy link"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="ob-actions"><button className="secondary-button" type="button" onClick={() => void load(key)} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button></div>
      </div>
    </main>
  );
}

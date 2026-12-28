import { billingAddressLine } from "@/lib/onboardGhl";
import type { ClientRecord } from "@/lib/onboardTypes";

/**
 * Tells the team a client's business details are in, by email.
 * Sends through the same Resend account the assessment uses.
 * Recipients come from ONBOARD_NOTIFY_EMAILS (comma separated), or PPA_RESULTS_EMAIL when that is not set.
 */

function esc(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function notifyRecipients() {
  const raw = process.env.ONBOARD_NOTIFY_EMAILS || process.env.PPA_RESULTS_EMAIL || "";
  return raw.split(",").map((x) => x.trim()).filter(Boolean);
}

export async function emailFactsSubmitted(record: ClientRecord, adminUrl: string, updated: boolean, crmNote: string): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.PPA_FROM_EMAIL;
  const to = notifyRecipients();
  const facts = record.facts;
  if (!apiKey || !from || !to.length) {
    // Name the missing settings (names only, never values) so the team view says what to fix.
    const missing = [!apiKey ? "RESEND_API_KEY" : "", !from ? "PPA_FROM_EMAIL" : "", !to.length ? "ONBOARD_NOTIFY_EMAILS" : ""].filter(Boolean);
    return { sent: false, error: `Team email is not set up. Missing in this environment: ${missing.join(", ")}.` };
  }
  if (!facts) return { sent: false, error: "No details to send." };

  const standing = [facts.licensed ? "Licensed" : "", facts.insured ? "Insured" : "", facts.bonded ? "Bonded" : ""].filter(Boolean).join(", ") || "None ticked";
  const rows: Array<[string, string]> = [
    ["Legal business name", facts.legalName],
    ["Kind of work", facts.industry],
    ["Business type", facts.businessType],
    ["EIN", facts.ein.length === 9 ? `${facts.ein.slice(0, 2)}-${facts.ein.slice(2)}` : facts.ein],
    ["Billing address", billingAddressLine(facts)],
    ["Contact", `${facts.contactName}, ${facts.title}`],
    ["Business email", facts.businessEmail],
    ["Business phone", facts.businessPhone],
    ["Cell phone", facts.cellPhone],
    ["Website", facts.website || "None given"],
    ["Facebook page", facts.facebookPage || "None given"],
    ["Wants work from", facts.targetAreas],
    ["Areas to avoid", facts.avoidAreas || "None"],
    ["Licensed, insured, bonded", standing],
    ["License number", facts.licenseNumber || "None given"],
  ];
  const table = rows
    .map(([label, value]) => `<tr><td style="padding:6px 14px 6px 0;color:#5A6577;vertical-align:top;white-space:nowrap">${esc(label)}</td><td style="padding:6px 0;color:#172232">${esc(value)}</td></tr>`)
    .join("");
  const headline = updated ? "updated their business details" : "finished their business details";
  const html = `<div style="font-family:Arial,sans-serif;color:#172232;line-height:1.55;font-size:15px">
<h2 style="margin:0 0 10px;font-size:19px">${esc(record.company)} ${headline}</h2>
<p style="margin:0 0 14px">${updated ? "They changed something in step 1 of the onboarding portal. The current details are below." : "Step 1 of the onboarding portal is done. Sam, this is everything needed to create the sub-account and start the texting registration."}</p>
<table style="border-collapse:collapse;margin:0 0 16px">${table}</table>
<p style="margin:0 0 8px">${esc(crmNote)}</p>
<p style="margin:0"><a href="${esc(adminUrl)}" style="color:#9A5522;font-weight:bold">Open the team view</a></p>
</div>`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: `${updated ? "Onboarding details updated" : "Onboarding details in"}: ${record.company}`,
        html,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      console.error("Onboarding team email error", response.status, await response.text().catch(() => ""));
      return { sent: false, error: `Email service answered ${response.status}.` };
    }
    return { sent: true };
  } catch (error) {
    console.error("Onboarding team email failed", error);
    return { sent: false, error: "Email service did not answer in time." };
  }
}

/** Tells the team the Drive folder and project form exist, and what has to be done by hand before the client is told. */
export async function emailDriveReady(record: ClientRecord, links: { folder: string; formEdit: string }, crmNote: string): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.PPA_FROM_EMAIL;
  const to = notifyRecipients();
  if (!apiKey || !from || !to.length) {
    const missing = [!apiKey ? "RESEND_API_KEY" : "", !from ? "PPA_FROM_EMAIL" : "", !to.length ? "ONBOARD_NOTIFY_EMAILS" : ""].filter(Boolean);
    return { sent: false, error: `Team email is not set up. Missing in this environment: ${missing.join(", ")}.` };
  }
  const link = (href: string, text: string) => `<a href="${esc(href)}" style="color:#9A5522;font-weight:bold">${esc(text)}</a>`;
  const html = `<div style="font-family:Arial,sans-serif;color:#172232;line-height:1.55;font-size:15px">
<h2 style="margin:0 0 10px;font-size:19px">${esc(record.company)}: Drive folder and project form are created</h2>
<p style="margin:0 0 14px">The folder, its five subfolders and their copy of the Project Showcase Intake Form are in Drive. The form can't take uploads yet. Google needs one person to open it first.</p>
<p style="margin:0 0 6px"><b>Sam, about 20 seconds:</b></p>
<ol style="margin:0 0 16px;padding-left:22px">
<li>${link(links.formEdit, "Open the form")}.</li>
<li>On the "Missing File Upload folders" message, click <b>Restore</b>.</li>
<li>Click <b>Publish</b>, top right.</li>
<li>In the CRM, add the tag <b>project form ready</b> to ${esc(record.contactName)}'s contact. That sends the client their folder and form links.</li>
</ol>
<p style="margin:0 0 8px">${link(links.folder, "Open the client's Drive folder")}</p>
<p style="margin:0">${esc(crmNote)}</p>
</div>`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: `Project form needs Restore and Publish: ${record.company}`, html }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) {
      console.error("Onboarding drive email error", response.status, await response.text().catch(() => ""));
      return { sent: false, error: `Email service answered ${response.status}.` };
    }
    return { sent: true };
  } catch (error) {
    console.error("Onboarding drive email failed", error);
    return { sent: false, error: "Email service did not answer in time." };
  }
}

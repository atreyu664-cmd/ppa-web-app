import type { ClientRecord, StepId } from "@/lib/onboardTypes";

/**
 * Tells the CRM what just happened, by posting to an inbound webhook.
 * It never blocks or fails the client's step: a CRM outage must not stop onboarding.
 */
export async function notifyCrm(event: string, record: ClientRecord, link: string, step?: StepId) {
  const url = process.env.ONBOARD_GHL_WEBHOOK_URL;
  if (!url) return;
  const payload = {
    event,
    step: step ?? null,
    at: new Date().toISOString(),
    portalUrl: link,
    ghlContactId: record.ghlContactId,
    company: record.company,
    contactName: record.contactName,
    email: record.email,
    steps: record.steps,
    // Sent on the business-facts step only, so the CRM can fill the contact and start phone registration.
    facts: step === "facts" ? record.facts : undefined,
  };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!response.ok) console.error("Onboarding CRM webhook error", response.status);
  } catch (error) {
    console.error("Onboarding CRM webhook failed", error);
  }
}

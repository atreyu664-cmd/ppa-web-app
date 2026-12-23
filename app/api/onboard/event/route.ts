import { NextResponse } from "next/server";
import { adminKeyFrom, checkAdminKey } from "@/lib/onboardAuth";
import { findTokenByGhlContact, isToken, loadClient, onboardStorageEnabled, saveClient } from "@/lib/onboardStore";
import { cleanText } from "@/lib/onboardValidate";

export const runtime = "nodejs";

/**
 * Lets the CRM tick a step from its side.
 * Used when a kickoff call is booked on the calendar, so the client does not have to confirm it by hand.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  if (!checkAdminKey(adminKeyFrom(request, body))) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }
  if (!onboardStorageEnabled()) {
    return NextResponse.json({ error: "Onboarding storage is not configured." }, { status: 503 });
  }
  if (body.event !== "kickoff_booked") {
    return NextResponse.json({ error: "Unknown event." }, { status: 400 });
  }
  try {
    const token = isToken(body.token) ? body.token : await findTokenByGhlContact(cleanText(body.ghlContactId, 64));
    const record = token ? await loadClient(token) : null;
    if (!record) return NextResponse.json({ error: "No portal found for that contact." }, { status: 404 });
    if (!record.steps.kickoff.done) {
      const now = new Date().toISOString();
      // A booked call closes the "get ready" step too. Business details and the assessment are never ticked from here.
      for (const id of ["ready", "kickoff"] as const) {
        if (!record.steps[id].done) record.steps[id] = { done: true, at: now };
      }
      await saveClient(record);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Onboarding event error", error);
    return NextResponse.json({ error: "Unable to record that event." }, { status: 500 });
  }
}

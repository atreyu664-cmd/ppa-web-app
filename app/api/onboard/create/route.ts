import { NextResponse } from "next/server";
import { adminKeyFrom, checkAdminKey, portalUrl } from "@/lib/onboardAuth";
import { findContactIdByEmail, ghlEnabled, writePortalLink } from "@/lib/onboardGhl";
import { notifyCrm } from "@/lib/onboardNotify";
import { createClient, onboardStorageEnabled } from "@/lib/onboardStore";
import { cleanText } from "@/lib/onboardValidate";

export const runtime = "nodejs";

/** Creates a client's portal link. Called by the internal view or by a CRM workflow when a deal is paid. */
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
  const company = cleanText(body.company);
  const contactName = cleanText(body.contactName, 120);
  const email = cleanText(body.email);
  let ghlContactId = cleanText(body.ghlContactId, 64) || null;
  if (!company || !contactName) {
    return NextResponse.json({ error: "company and contactName are required." }, { status: 400 });
  }
  try {
    // Every client already has a contact from when they were a lead. With no id given, find it by email.
    if (!ghlContactId && email && ghlEnabled()) ghlContactId = await findContactIdByEmail(email);
    const { record, existing } = await createClient({ company, contactName, email, ghlContactId });
    const url = portalUrl(request, record.token);
    if (!existing) await notifyCrm("portal_created", record, url);
    let crm: { linked: boolean; note: string };
    if (!ghlEnabled()) crm = { linked: false, note: "The CRM connection is not set up." };
    else if (!record.ghlContactId) crm = { linked: false, note: "No contact in the CRM has that email, so their details won't be added to a contact. Create the link again with the contact's email or CRM contact ID." };
    else {
      const written = await writePortalLink(record.ghlContactId, url);
      crm = written.ok
        ? { linked: true, note: "Linked to their contact in the CRM. The portal link is saved on it." }
        : { linked: true, note: `Linked to their contact, but the portal link could not be saved on it (${written.error}).` };
    }
    return NextResponse.json({ token: record.token, url, existing, crm });
  } catch (error) {
    console.error("Onboarding create error", error);
    return NextResponse.json({ error: "Unable to create the portal link." }, { status: 500 });
  }
}

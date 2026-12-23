import { NextResponse } from "next/server";
import { portalUrl } from "@/lib/onboardAuth";
import { getContact, ghlEnabled, writePortalLink } from "@/lib/onboardGhl";
import { notifyCrm } from "@/lib/onboardNotify";
import { createClient, onboardStorageEnabled } from "@/lib/onboardStore";

export const runtime = "nodejs";

/**
 * Called by the CRM workflow when a deal is marked closed. Creates the client's portal link and saves it on their contact.
 *
 * It takes no key. Instead it trusts only the CRM itself: it reads the contact back with our own token,
 * and goes ahead only when that contact carries a "paid" tag. The link is never returned to the caller,
 * so calling this from outside achieves nothing beyond what the workflow already does.
 */
const PAID_TAGS = (process.env.ONBOARD_START_TAGS || "paid client,client closed").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);

function contactIdFrom(body: Record<string, unknown>) {
  const custom = (body.customData && typeof body.customData === "object" ? body.customData : {}) as Record<string, unknown>;
  for (const value of [custom.contact_id, custom.contactId, body.contact_id, body.contactId, body.ghlContactId]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 });
  }
  if (!onboardStorageEnabled() || !ghlEnabled()) {
    return NextResponse.json({ ok: false, error: "The portal is not connected to the CRM." }, { status: 503 });
  }
  const contactId = contactIdFrom(body);
  if (!contactId) return NextResponse.json({ ok: false, error: "No contact id was sent." }, { status: 400 });

  try {
    const contact = await getContact(contactId);
    if (!contact) return NextResponse.json({ ok: false, error: "That contact was not found." }, { status: 404 });
    if (!contact.tags.some((tag) => PAID_TAGS.includes(tag))) {
      return NextResponse.json({ ok: false, error: "That contact is not marked as a paid client." }, { status: 403 });
    }
    const { record, existing } = await createClient({
      company: contact.company || contact.name || "New client",
      contactName: contact.name || "there",
      email: contact.email,
      ghlContactId: contact.id,
    });
    const url = portalUrl(request, record.token);
    const written = await writePortalLink(contact.id, url);
    if (!existing) await notifyCrm("portal_created", record, url);
    if (!written.ok) {
      console.error("Onboarding start: link not saved on contact", written.error);
      return NextResponse.json({ ok: false, error: "The link was created but could not be saved on the contact." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, existing });
  } catch (error) {
    console.error("Onboarding start error", error);
    return NextResponse.json({ ok: false, error: "Unable to start onboarding for that contact." }, { status: 500 });
  }
}

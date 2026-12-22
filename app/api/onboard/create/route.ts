import { NextResponse } from "next/server";
import { adminKeyFrom, checkAdminKey, portalUrl } from "@/lib/onboardAuth";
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
  const ghlContactId = cleanText(body.ghlContactId, 64) || null;
  if (!company || !contactName) {
    return NextResponse.json({ error: "company and contactName are required." }, { status: 400 });
  }
  try {
    const { record, existing } = await createClient({ company, contactName, email, ghlContactId });
    const url = portalUrl(request, record.token);
    if (!existing) await notifyCrm("portal_created", record, url);
    return NextResponse.json({ token: record.token, url, existing });
  } catch (error) {
    console.error("Onboarding create error", error);
    return NextResponse.json({ error: "Unable to create the portal link." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { DRIVE_ID, folderUrl, formEditUrl, formViewUrl } from "@/lib/onboardDrive";
import { emailDriveReady } from "@/lib/onboardEmail";
import { ghlEnabled, writeDriveLinks } from "@/lib/onboardGhl";
import { isToken, loadClient, onboardStorageEnabled, saveClient } from "@/lib/onboardStore";

export const runtime = "nodejs";

/**
 * Called by the Drive automation once the client's folder and project form exist.
 * It is trusted because it must carry the client's own portal token, which only the portal, the client and the automation hold,
 * and because it only goes ahead for a client whose folder was actually requested.
 * It saves the two links on the CRM contact and tells the team what to do by hand.
 */
async function readBody(request: Request): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(await request.text()));
  }
  return (await request.json()) as Record<string, unknown>;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await readBody(request);
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 });
  }
  if (!onboardStorageEnabled()) return NextResponse.json({ ok: false, error: "The portal is not available." }, { status: 503 });
  const token = body.token;
  const folderId = typeof body.folder_id === "string" ? body.folder_id.trim() : "";
  const formId = typeof body.form_id === "string" ? body.form_id.trim() : "";
  if (!isToken(token)) return NextResponse.json({ ok: false, error: "Unknown client." }, { status: 404 });
  if (!DRIVE_ID.test(folderId) || !DRIVE_ID.test(formId)) {
    return NextResponse.json({ ok: false, error: "folder_id and form_id are required." }, { status: 400 });
  }
  try {
    const record = await loadClient(token);
    if (!record) return NextResponse.json({ ok: false, error: "Unknown client." }, { status: 404 });
    if (!record.drive?.requestedAt) return NextResponse.json({ ok: false, error: "No folder was requested for this client." }, { status: 409 });
    // Written once. A repeat with the same ids is fine; different ids are refused.
    if (record.drive.folderId) {
      const same = record.drive.folderId === folderId && record.drive.formId === formId;
      return NextResponse.json(same ? { ok: true, repeat: true } : { ok: false, error: "This client already has a folder." }, { status: same ? 200 : 409 });
    }
    record.drive = { ...record.drive, folderId, formId, readyAt: new Date().toISOString() };
    const saved = await saveClient(record);

    let crmNote = "No CRM contact is linked, so the links were not saved to a contact.";
    if (saved.ghlContactId && ghlEnabled()) {
      const written = await writeDriveLinks(saved.ghlContactId, folderUrl(folderId), formViewUrl(formId));
      crmNote = written.ok
        ? "Both links are saved on their contact in the CRM."
        : `The links did NOT save on their contact in the CRM (${written.error}). Fix that before adding the tag.`;
    }
    const mail = await emailDriveReady(saved, { folder: folderUrl(folderId), formEdit: formEditUrl(formId) }, crmNote);
    return NextResponse.json({ ok: true, emailed: mail.sent });
  } catch (error) {
    console.error("Onboarding drive-ready error", error);
    return NextResponse.json({ ok: false, error: "Unable to record the folder." }, { status: 500 });
  }
}

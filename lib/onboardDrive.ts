import type { ClientRecord } from "@/lib/onboardTypes";

/**
 * Asks the Drive automation (a Zap) to create the client's folder, its subfolders and their copy of the project form.
 * The Zap answers later by calling /api/onboard/drive-ready with the folder and form ids.
 * Needs ONBOARD_DRIVE_WEBHOOK_URL, the Zap's "Catch Hook" address. Without it nothing is requested.
 */

export const DRIVE_ID = /^[A-Za-z0-9_-]{20,120}$/;

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`;
/** What the client fills in. */
export const formViewUrl = (id: string) => `https://docs.google.com/forms/d/${id}/viewform`;
/** What the team opens to restore the upload folders and publish. */
export const formEditUrl = (id: string) => `https://docs.google.com/forms/d/${id}/edit`;

export function driveEnabled() {
  return Boolean(process.env.ONBOARD_DRIVE_WEBHOOK_URL);
}

export async function requestDriveFolder(record: ClientRecord, baseUrl: string): Promise<{ requested: boolean; error?: string }> {
  const hook = process.env.ONBOARD_DRIVE_WEBHOOK_URL;
  if (!hook) return { requested: false, error: "Drive automation is not set up." };
  if (!record.facts) return { requested: false, error: "No business details yet." };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: record.token,
        company: record.facts.legalName,
        contact_id: record.ghlContactId ?? "",
        callback_url: `${baseUrl}/api/onboard/drive-ready`,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!response.ok) return { requested: false, error: `Drive automation answered ${response.status}.` };
    return { requested: true };
  } catch (error) {
    console.error("Onboarding drive request failed", error);
    return { requested: false, error: "Drive automation did not answer in time." };
  }
}

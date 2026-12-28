import type { ClientRecord } from "@/lib/onboardTypes";

/**
 * Writes what a client submits in the portal onto their existing GoHighLevel contact.
 * It never creates a contact: every client already has one from when they were a lead.
 * Needs GHL_API_TOKEN (a private integration token for the sub-account). Without it, nothing here runs.
 */

// GHL_API_BASE exists for local testing only.
const BASE = (process.env.GHL_API_BASE || "https://services.leadconnectorhq.com").replace(/\/$/, "");
const API_VERSION = "2021-07-28";
const DEFAULT_LOCATION = "QwLW4z2ONWAwrPfAMRyP";

/** Contact custom field ids in the Strategic Visibility sub-account. */
const FIELD = {
  portalLink: "XFRWAh9XJNJp7fix61Zc",
  legalName: "1SjjXg0n1nIxsdPQzEL2",
  ein: "XmqxtbrFmqXhyU8yBS8N",
  billingAddress: "28VsQoXaT3CiSjFOSsgM",
  cellPhone: "ufsqiAvTNR2rgYIVrRw3",
  facebookPage: "P29GZBpI3eaNeVUV24lG",
  targetAreas: "y2GwigkwKNKMb4Hq77Iz",
  avoidAreas: "A6aIC5qUr7wiLxvLHBrQ",
  licensedInsuredBonded: "0TjherVWX5TQafsx1CAf",
  licenseNumber: "BI1h4ZUZJiIr5qTPKEU2",
  industry: "iaFqfOiFPAuTxdzIp1w8",
  driveFolderLink: "SGECqz1BlNhgvcS8ubQQ",
  projectFormLink: "Qb45yjqgCtTDChY3TfV8",
} as const;

/** Added to the contact when the client submits their business details. */
const STEP_ONE_TAG = process.env.ONBOARD_STEP_ONE_TAG || "onboarding form complete";

export type CrmResult = { ok: boolean; error?: string };

export function ghlEnabled() {
  return Boolean(process.env.GHL_API_TOKEN);
}

function locationId() {
  return process.env.GHL_LOCATION_ID || DEFAULT_LOCATION;
}

async function call(method: "GET" | "PUT" | "POST", path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.GHL_API_TOKEN}`,
        Version: API_VERSION,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
    const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: response.status, json };
  } finally {
    clearTimeout(timer);
  }
}

function describe(status: number, json: Record<string, unknown> | null) {
  const message = json && typeof json.message === "string" ? json.message : Array.isArray(json?.message) ? (json?.message as unknown[]).join("; ") : "";
  return `CRM answered ${status}${message ? `: ${message}` : ""}`.slice(0, 240);
}

/** Finds the existing contact for an email address. Returns null when there is none. */
export async function findContactIdByEmail(email: string): Promise<string | null> {
  if (!ghlEnabled() || !email) return null;
  try {
    const query = new URLSearchParams({ locationId: locationId(), email });
    const { status, json } = await call("GET", `/contacts/search/duplicate?${query.toString()}`);
    if (status !== 200 || !json) return null;
    const contact = json.contact as { id?: unknown } | null | undefined;
    return contact && typeof contact.id === "string" ? contact.id : null;
  } catch (error) {
    console.error("Onboarding CRM lookup failed", error);
    return null;
  }
}

export type CrmContact = { id: string; name: string; email: string; company: string; tags: string[] };

/** Reads the contact a portal link is being made for. Returns null when it does not exist. */
export async function getContact(contactId: string): Promise<CrmContact | null> {
  if (!ghlEnabled() || !/^[A-Za-z0-9]{10,40}$/.test(contactId)) return null;
  try {
    const { status, json } = await call("GET", `/contacts/${encodeURIComponent(contactId)}`);
    if (status !== 200 || !json) return null;
    const c = (json.contact ?? {}) as Record<string, unknown>;
    if (typeof c.id !== "string") return null;
    const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const name = str(c.name) || [str(c.firstName), str(c.lastName)].filter(Boolean).join(" ") || str(c.contactName);
    return {
      id: c.id,
      name,
      email: str(c.email),
      company: str(c.companyName),
      tags: Array.isArray(c.tags) ? c.tags.filter((t): t is string => typeof t === "string").map((t) => t.toLowerCase()) : [],
    };
  } catch (error) {
    console.error("Onboarding CRM contact read failed", error);
    return null;
  }
}

/** The kickoff call calendar in the Strategic Visibility sub-account. */
const KICKOFF_CALENDAR_ID = process.env.ONBOARD_KICKOFF_CALENDAR_ID || "dQtXYVjJ6LgG6AEA7iDc";

/**
 * True when the contact has a live booking on the kickoff calendar.
 * Cancelled and invalid bookings do not count. Any failure reads as "not booked", so the client can still confirm by hand.
 */
export async function contactHasKickoffBooking(contactId: string): Promise<boolean> {
  if (!ghlEnabled() || !/^[A-Za-z0-9]{10,40}$/.test(contactId)) return false;
  try {
    const { status, json } = await call("GET", `/contacts/${encodeURIComponent(contactId)}/appointments`);
    if (status !== 200 || !json || !Array.isArray(json.events)) return false;
    return (json.events as Record<string, unknown>[]).some((event) => {
      const state = String(event.appointmentStatus ?? event.status ?? "").toLowerCase();
      return event.calendarId === KICKOFF_CALENDAR_ID && event.deleted !== true && state !== "cancelled" && state !== "invalid";
    });
  } catch (error) {
    console.error("Onboarding CRM appointment read failed", error);
    return false;
  }
}

/** Saves the client's portal link on their contact, so emails and texts from the CRM can use it. */
export async function writePortalLink(contactId: string, url: string): Promise<CrmResult> {
  if (!ghlEnabled()) return { ok: false, error: "CRM connection is not set up." };
  try {
    const { status, json } = await call("PUT", `/contacts/${encodeURIComponent(contactId)}`, {
      customFields: [{ id: FIELD.portalLink, field_value: url }],
    });
    return status >= 200 && status < 300 ? { ok: true } : { ok: false, error: describe(status, json) };
  } catch (error) {
    console.error("Onboarding CRM link write failed", error);
    return { ok: false, error: "CRM did not answer in time." };
  }
}

/** Saves the client's Drive folder link and project form link on their contact, for the CRM email that sends them. */
export async function writeDriveLinks(contactId: string, folderUrl: string, formUrl: string): Promise<CrmResult> {
  if (!ghlEnabled()) return { ok: false, error: "CRM connection is not set up." };
  try {
    const { status, json } = await call("PUT", `/contacts/${encodeURIComponent(contactId)}`, {
      customFields: [
        { id: FIELD.driveFolderLink, field_value: folderUrl },
        { id: FIELD.projectFormLink, field_value: formUrl },
      ],
    });
    return status >= 200 && status < 300 ? { ok: true } : { ok: false, error: describe(status, json) };
  } catch (error) {
    console.error("Onboarding CRM drive link write failed", error);
    return { ok: false, error: "CRM did not answer in time." };
  }
}

export function billingAddressLine(facts: NonNullable<ClientRecord["facts"]>) {
  return `${facts.street}, ${facts.city}, ${facts.state} ${facts.zip}`;
}

/**
 * Adds the business details to the contact.
 * Onboarding fields are always written. The contact's own name, email and phone are never touched.
 * Address and website are filled only where the contact has none.
 */
export async function syncFactsToContact(record: ClientRecord): Promise<CrmResult> {
  if (!ghlEnabled()) return { ok: false, error: "CRM connection is not set up." };
  if (!record.ghlContactId) return { ok: false, error: "No CRM contact is linked to this client." };
  const facts = record.facts;
  if (!facts) return { ok: false, error: "No details to send." };
  try {
    const contactPath = `/contacts/${encodeURIComponent(record.ghlContactId)}`;
    const current = await call("GET", contactPath);
    if (current.status !== 200 || !current.json) return { ok: false, error: describe(current.status, current.json) };
    const contact = (current.json.contact ?? {}) as Record<string, unknown>;
    const blank = (key: string) => typeof contact[key] !== "string" || !(contact[key] as string).trim();

    const standing = [facts.licensed ? "Licensed" : "", facts.insured ? "Insured" : "", facts.bonded ? "Bonded" : ""].filter(Boolean);
    const body: Record<string, unknown> = {
      customFields: [
        { id: FIELD.legalName, field_value: facts.legalName },
        { id: FIELD.ein, field_value: facts.ein },
        { id: FIELD.billingAddress, field_value: billingAddressLine(facts) },
        { id: FIELD.cellPhone, field_value: facts.cellPhone },
        { id: FIELD.facebookPage, field_value: facts.facebookPage },
        { id: FIELD.targetAreas, field_value: facts.targetAreas },
        { id: FIELD.avoidAreas, field_value: facts.avoidAreas },
        { id: FIELD.licensedInsuredBonded, field_value: standing },
        { id: FIELD.licenseNumber, field_value: facts.licenseNumber },
      ],
    };
    // Industry is an older field that may already hold an answer from when they were a lead. Leave that alone.
    const existing = Array.isArray(contact.customFields) ? (contact.customFields as Array<{ id?: unknown; value?: unknown }>) : [];
    const industryNow = existing.find((f) => f.id === FIELD.industry)?.value;
    if (industryNow === undefined || industryNow === null || industryNow === "") {
      (body.customFields as unknown[]).push({ id: FIELD.industry, field_value: facts.industry });
    }
    if (blank("address1")) {
      body.address1 = facts.street;
      if (blank("city")) body.city = facts.city;
      if (blank("state")) body.state = facts.state;
      if (blank("postalCode")) body.postalCode = facts.zip;
    }
    if (facts.website && blank("website")) body.website = facts.website;

    const { status, json } = await call("PUT", contactPath, body);
    if (status < 200 || status >= 300) return { ok: false, error: describe(status, json) };

    // Mark the contact so CRM workflows can react to step 1 being done. Adding a tag never removes the others.
    const tagged = await call("POST", `${contactPath}/tags`, { tags: [STEP_ONE_TAG] });
    if (tagged.status < 200 || tagged.status >= 300) {
      return { ok: false, error: `Details were written, but the "${STEP_ONE_TAG}" tag was not added (${describe(tagged.status, tagged.json)})` };
    }
    return { ok: true };
  } catch (error) {
    console.error("Onboarding CRM sync failed", error);
    return { ok: false, error: "CRM did not answer in time." };
  }
}

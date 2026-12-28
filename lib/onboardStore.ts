import { randomBytes } from "node:crypto";
import { emptySteps, normalizeRecord, type ClientRecord } from "@/lib/onboardTypes";

/**
 * Client records for the onboarding portal.
 * Uses the same Upstash Redis REST connection as the PPA session store.
 * Records have no expiry: a client's onboarding record is kept until it is deleted.
 */

type Cfg = { url: string; token: string };

function config(): Cfg | null {
  // Vercel's Upstash integration names these KV_REST_API_*. A database added by hand uses UPSTASH_REDIS_REST_*.
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)?.replace(/\/$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

// Local testing only. Never set ONBOARD_DEV_MEMORY in production: data is lost on every restart.
const devMemory = process.env.ONBOARD_DEV_MEMORY === "1";
const g = globalThis as unknown as { __onboardMem?: Map<string, string>; __onboardSet?: Set<string> };
const mem = (g.__onboardMem ??= new Map<string, string>());
const memSet = (g.__onboardSet ??= new Set<string>());

export function onboardStorageEnabled() {
  return Boolean(config()) || devMemory;
}

async function command(args: Array<string | number>): Promise<unknown> {
  const cfg = config();
  if (!cfg) throw new Error("Onboarding storage is not configured.");
  const response = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Onboarding store error: ${response.status}`);
  const json = (await response.json()) as { result?: unknown };
  return json.result ?? null;
}

const clientKey = (token: string) => `onboard:client:${token}`;
const ghlKey = (contactId: string) => `onboard:ghl:${contactId}`;
const INDEX_KEY = "onboard:clients";

export function isToken(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
}

async function getString(key: string): Promise<string | null> {
  if (!config() && devMemory) return mem.get(key) ?? null;
  const result = await command(["GET", key]);
  return typeof result === "string" ? result : null;
}

async function setString(key: string, value: string) {
  if (!config() && devMemory) {
    mem.set(key, value);
    return;
  }
  await command(["SET", key, value]);
}

export async function loadClient(token: string): Promise<ClientRecord | null> {
  if (!isToken(token)) return null;
  const raw = await getString(clientKey(token));
  if (!raw) return null;
  try {
    return normalizeRecord(JSON.parse(raw) as ClientRecord);
  } catch {
    return null;
  }
}

export async function saveClient(record: ClientRecord) {
  const next = { ...record, updatedAt: new Date().toISOString() };
  await setString(clientKey(record.token), JSON.stringify(next));
  return next;
}

export async function findTokenByGhlContact(contactId: string): Promise<string | null> {
  if (!contactId) return null;
  const token = await getString(ghlKey(contactId));
  return isToken(token) ? token : null;
}

export async function createClient(input: {
  company: string;
  contactName: string;
  email: string;
  ghlContactId: string | null;
}): Promise<{ record: ClientRecord; existing: boolean }> {
  // Same CRM contact asked twice (a workflow retry, for example) gets the same link back.
  if (input.ghlContactId) {
    const existingToken = await findTokenByGhlContact(input.ghlContactId);
    if (existingToken) {
      const existing = await loadClient(existingToken);
      if (existing) return { record: existing, existing: true };
    }
  }
  const token = randomBytes(16).toString("hex");
  const now = new Date().toISOString();
  const record: ClientRecord = {
    token,
    company: input.company,
    contactName: input.contactName,
    email: input.email,
    ghlContactId: input.ghlContactId,
    createdAt: now,
    updatedAt: now,
    steps: emptySteps(),
    facts: null,
  };
  await setString(clientKey(token), JSON.stringify(record));
  if (input.ghlContactId) await setString(ghlKey(input.ghlContactId), token);
  if (!config() && devMemory) memSet.add(token);
  else await command(["SADD", INDEX_KEY, token]);
  return { record, existing: false };
}

export async function listClients(): Promise<ClientRecord[]> {
  let tokens: string[];
  if (!config() && devMemory) tokens = [...memSet];
  else {
    const result = await command(["SMEMBERS", INDEX_KEY]);
    tokens = Array.isArray(result) ? result.filter(isToken) : [];
  }
  const records = await Promise.all(tokens.map((t) => loadClient(t)));
  return records
    .filter((r): r is ClientRecord => Boolean(r))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** True once the PPA session tied to this client holds a finished Blueprint. */
/**
 * Removes a client and everything saved for them: their record, their place in the list,
 * the link to their CRM contact and their saved assessment. Used to clear out test clients.
 * Returns false when there is no such client.
 */
export async function removeClient(token: string): Promise<boolean> {
  const record = await loadClient(token);
  if (!record) return false;
  const keys = [clientKey(token), `ppa:session:${ppaSessionIdFor(token)}`];
  if (record.ghlContactId) keys.push(ghlKey(record.ghlContactId));
  if (!config() && devMemory) {
    for (const key of keys) mem.delete(key);
    memSet.delete(token);
    return true;
  }
  await command(["SREM", INDEX_KEY, token]);
  await command(["DEL", ...keys]);
  return true;
}

export async function assessmentFinished(token: string): Promise<boolean> {
  const raw = await getString(`ppa:session:${ppaSessionIdFor(token)}`);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { blueprint?: unknown };
    return Boolean(parsed.blueprint);
  } catch {
    return false;
  }
}

/** The PPA saves under this id for a portal client, so the assessment resumes on any device. */
export function ppaSessionIdFor(token: string) {
  return `client-${token}`;
}

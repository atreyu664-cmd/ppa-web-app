import { timingSafeEqual } from "node:crypto";

/** Checks the admin key used by the internal view and by CRM workflows. */
export function checkAdminKey(value: unknown) {
  const expected = process.env.ONBOARD_ADMIN_KEY;
  if (!expected || typeof value !== "string" || !value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function adminKeyFrom(request: Request, body?: { key?: unknown }) {
  return request.headers.get("x-onboard-key") || (typeof body?.key === "string" ? body.key : "");
}

export function portalUrl(request: Request, token: string) {
  const base = (process.env.ONBOARD_BASE_URL || new URL(request.url).origin).replace(/\/$/, "");
  return `${base}/onboard/${token}`;
}

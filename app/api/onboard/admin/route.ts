import { NextResponse } from "next/server";
import { adminKeyFrom, checkAdminKey, portalUrl } from "@/lib/onboardAuth";
import { isToken, listClients, onboardStorageEnabled, removeClient } from "@/lib/onboardStore";

export const runtime = "nodejs";

/** The internal list of every client in onboarding. */
export async function GET(request: Request) {
  if (!checkAdminKey(adminKeyFrom(request))) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }
  if (!onboardStorageEnabled()) {
    return NextResponse.json({ error: "Onboarding storage is not configured." }, { status: 503 });
  }
  try {
    const clients = await listClients();
    return NextResponse.json({
      clients: clients.map((c) => ({ ...c, url: portalUrl(request, c.token) })),
    });
  } catch (error) {
    console.error("Onboarding admin error", error);
    return NextResponse.json({ error: "Unable to load clients." }, { status: 500 });
  }
}

/** Removes one client from the portal, for clearing out test clients. It does not touch the CRM or Drive. */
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
  if (body.action !== "remove" || !isToken(body.token)) {
    return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  }
  try {
    const removed = await removeClient(body.token);
    if (!removed) return NextResponse.json({ error: "No such client." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Onboarding remove error", error);
    return NextResponse.json({ error: "Unable to remove that client." }, { status: 500 });
  }
}

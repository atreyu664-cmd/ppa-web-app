import { NextResponse } from "next/server";
import { adminKeyFrom, checkAdminKey, portalUrl } from "@/lib/onboardAuth";
import { listClients, onboardStorageEnabled } from "@/lib/onboardStore";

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

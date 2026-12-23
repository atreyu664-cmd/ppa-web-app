import { NextResponse } from "next/server";
import { portalUrl } from "@/lib/onboardAuth";
import { notifyCrm } from "@/lib/onboardNotify";
import { assessmentFinished, isToken, loadClient, onboardStorageEnabled, saveClient } from "@/lib/onboardStore";
import { toPublic } from "@/lib/onboardTypes";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!isToken(token)) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  if (!onboardStorageEnabled()) {
    return NextResponse.json({ error: "The portal is not available right now." }, { status: 503 });
  }
  try {
    let record = await loadClient(token);
    if (!record) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });

    // The assessment marks itself done: once its saved session holds a Blueprint, tick the step.
    if (!record.steps.assessment.done && (await assessmentFinished(token).catch(() => false))) {
      record.steps.assessment = { done: true, at: new Date().toISOString() };
      record = await saveClient(record);
      await notifyCrm("step_completed", record, portalUrl(request, token), "assessment");
    }

    return NextResponse.json({
      client: toPublic(record),
      calendarUrl: process.env.ONBOARD_KICKOFF_CALENDAR_URL || null,
    });
  } catch (error) {
    console.error("Onboarding load error", error);
    return NextResponse.json({ error: "Unable to load your portal. Please try again." }, { status: 500 });
  }
}

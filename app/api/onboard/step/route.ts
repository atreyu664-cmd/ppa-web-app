import { NextResponse } from "next/server";
import { portalUrl } from "@/lib/onboardAuth";
import { requestDriveFolder } from "@/lib/onboardDrive";
import { emailFactsSubmitted } from "@/lib/onboardEmail";
import { ghlEnabled, syncFactsToContact } from "@/lib/onboardGhl";
import { notifyCrm } from "@/lib/onboardNotify";
import { assessmentFinished, isToken, loadClient, onboardStorageEnabled, ppaSessionIdFor, saveClient } from "@/lib/onboardStore";
import { SESSION_COOKIE, SESSION_MAX_AGE } from "@/lib/sessionStore";
import { STEP_IDS, toPublic, type StepId } from "@/lib/onboardTypes";
import { validateFacts } from "@/lib/onboardValidate";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: { token?: unknown; step?: unknown; data?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  if (!isToken(body.token)) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });
  if (!onboardStorageEnabled()) {
    return NextResponse.json({ error: "The portal is not available right now." }, { status: 503 });
  }
  const step = body.step as StepId;
  if (!STEP_IDS.includes(step)) return NextResponse.json({ error: "Unknown step." }, { status: 400 });

  try {
    let record = await loadClient(body.token);
    if (!record) return NextResponse.json({ error: "This link is not valid." }, { status: 404 });

    const link = portalUrl(request, record.token);
    const now = new Date().toISOString();

    // The assessment ticks itself once its saved session holds a Blueprint. Check before judging step order.
    if (!record.steps.assessment.done && record.steps.facts.done && (await assessmentFinished(record.token).catch(() => false))) {
      record.steps.assessment = { done: true, at: now };
      record = await saveClient(record);
      await notifyCrm("step_completed", record, link, "assessment");
    }

    // Steps are done in order. A step opens once the one before it is finished.
    const index = STEP_IDS.indexOf(step);
    const previous = index > 0 ? STEP_IDS[index - 1] : null;
    if (previous && !record.steps[previous].done) {
      return NextResponse.json({ error: "Finish the step before this one first." }, { status: 409 });
    }

    if (step === "assessment") {
      // Opening the assessment ties its saved progress to this client, so it resumes on any device.
      // The step itself is ticked later, when the Blueprint is finished.
      const firstOpen = !record.assessmentOpenedAt;
      if (firstOpen) {
        record.assessmentOpenedAt = now;
        record = await saveClient(record);
      }
      const response = NextResponse.json({
        client: toPublic(record),
        assessmentUrl: `/onboard/${record.token}/assessment`,
        accessCode: process.env.PPA_ACCESS_CODE || null,
      });
      response.headers.append(
        "Set-Cookie",
        `${SESSION_COOKIE}=${encodeURIComponent(ppaSessionIdFor(record.token))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}`
      );
      if (firstOpen) await notifyCrm("assessment_opened", record, link, "assessment");
      return response;
    }

    if (step === "facts") {
      // On an edit the EIN field can be left blank, which keeps the one already on file.
      const incoming = (body.data && typeof body.data === "object" ? { ...(body.data as Record<string, unknown>) } : {}) as Record<string, unknown>;
      if (record.facts && (typeof incoming.ein !== "string" || !incoming.ein.trim())) incoming.ein = record.facts.ein;
      const { facts, missing } = validateFacts(incoming);
      if (missing.length) {
        return NextResponse.json({ error: "A few answers still need attention.", missing }, { status: 422 });
      }
      record.facts = facts;
    }

    const firstTime = !record.steps[step].done;
    record.steps[step] = { done: true, at: record.steps[step].at || now };
    let saved = await saveClient(record);
    if (firstTime || step === "facts") await notifyCrm("step_completed", saved, link, step);

    if (step === "facts") {
      // Put the details on the CRM contact, then tell the team. Neither can fail the client's step.
      const stamp = new Date().toISOString();
      const crm = ghlEnabled() ? await syncFactsToContact(saved) : null;
      const crmNote = !crm
        ? "The CRM connection is not set up, so nothing was written to the contact."
        : crm.ok
          ? "These details are now on their contact in the CRM."
          : `These details did NOT reach their contact in the CRM (${crm.error}). They are in the team view.`;
      const adminUrl = `${link.split("/onboard/")[0]}/onboard/admin`;
      const mail = await emailFactsSubmitted(saved, adminUrl, !firstTime, crmNote);
      // The Drive folder is asked for once. Editing step 1 later never makes a second folder.
      if (!saved.drive?.requestedAt) {
        const asked = await requestDriveFolder(saved, link.split("/onboard/")[0]);
        saved.drive = asked.requested ? { requestedAt: stamp } : asked.error === "Drive automation is not set up." ? null : { requestedAt: "", error: asked.error };
      }
      saved.crm = crm ? { ok: crm.ok, at: stamp, error: crm.error } : null;
      saved.teamEmail = { sent: mail.sent, at: stamp, error: mail.error };
      saved = await saveClient(saved);
    }
    return NextResponse.json({ client: toPublic(saved) });
  } catch (error) {
    console.error("Onboarding step error", error);
    return NextResponse.json({ error: "Unable to save that step. Please try again." }, { status: 500 });
  }
}

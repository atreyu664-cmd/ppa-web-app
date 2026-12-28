# Client Onboarding Portal (v1)

A step-by-step onboarding portal that lives inside the PPA web app. Each client gets one private link.

The live assessment at `/` works as before. `PpaApp` gained two optional settings (a storage key and a pre-filled access code) that only the portal uses. Everything else sits under `/onboard` and `/api/onboard`.

## What a client sees

`/onboard/<their-link>` walks them through four steps, in order, with a progress bar. Each step opens when the one before it is done.

1. Business details. The admin details for the CRM sub-account and phone registration, with a short welcome on top.
2. Positioning assessment. The PPA, shown inside the portal at `/onboard/<their-link>/assessment` and tied to this client. No access code to type.
3. Get ready. What to have on hand for the kickoff call. Opens once the Blueprint is finished.
4. Book the kickoff call, with what the call covers.

Progress saves on the server, so the same link works on any device.

## What you see

`/onboard/admin` lists every client, which steps are done, and how long since anything moved. You can also create a portal link there by hand. It asks for the admin key.

## Required setup in Vercel

The portal needs server-side storage. **The PPA treats this as optional, and it is currently off on the live site.** Turn it on first (steps are in `DEPLOYMENT.md` under "Server-side progress/results persistence").

```env
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...

# A long random string you make up. Protects the internal view and the CRM endpoints.
ONBOARD_ADMIN_KEY=...
```

If the database is added through Vercel's Upstash integration, Vercel names these `KV_REST_API_URL` and `KV_REST_API_TOKEN` instead. The app reads either pair, so nothing needs renaming.

### Writing to the CRM contact and emailing the team

```env
# Private integration token for the Strategic Visibility sub-account (View Contacts, Edit Contacts, View Custom Fields).
GHL_API_TOKEN=...

# Who gets the "business details are in" email. Comma separated. Falls back to PPA_RESULTS_EMAIL.
ONBOARD_NOTIFY_EMAILS=first@example.com, second@example.com, third@example.com
```

With `GHL_API_TOKEN` set:

- Creating a link with no CRM contact ID looks the contact up by email. The portal never creates a contact.
- The portal link is saved on the contact in the "Onboarding Portal Link" field.
- When step 1 is submitted, the details are written to the contact's onboarding fields (legal name, EIN, billing address, cell, Facebook page, target areas, areas to avoid, licensed/insured/bonded, license number, industry). The contact's name, email and phone are never changed. Street address and website are filled only where the contact has none.
- The tag `onboarding form complete` is added to the contact (change it with `ONBOARD_STEP_ONE_TAG`). Existing tags are left alone.
- The field ids live in `lib/onboardGhl.ts` and belong to the Strategic Visibility sub-account.

### The client's Drive folder and project form

```env
# The "Catch Hook" address of the Drive Zap. Copy it from the Zap's trigger step.
ONBOARD_DRIVE_WEBHOOK_URL=https://hooks.zapier.com/hooks/catch/...
```

The first time step 1 is submitted, the portal posts `{ token, company, contact_id, callback_url }` to that address. The Zap creates the client's folder (named with the legal business name), five subfolders (Project Showcases, Branding, Meta Ads, Google Ads, Website) and a copy of the project form inside Project Showcases, then posts `{ token, folder_id, form_id }` to `callback_url`, which is `/api/onboard/drive-ready`.

That call saves "Client Drive Folder Link" and "Project Showcase Form Link" on the CRM contact and emails the team. The form can't take uploads until someone opens it and clicks Restore and Publish. That is a Google Forms limit on copied forms. When that's done, adding the tag `project form ready` to the contact sends the client their links from a CRM workflow.

Editing step 1 later never asks for a second folder. The callback needs no key: it must carry the client's portal token and is accepted once, only for a client whose folder was requested.

### Starting onboarding from the CRM

`POST /api/onboard/start` is what the "client has paid" workflow calls, with the contact's id as `contact_id` (top level or inside `customData`). It needs no key. It reads the contact back from the CRM with `GHL_API_TOKEN` and only goes ahead when the contact carries a paid tag (`paid client` or `client closed`, or the list in `ONBOARD_START_TAGS`). It creates the portal link, saves it on the contact, and returns only `{ "ok": true }`. Calling it twice for the same contact returns the same link.

When step 1 is submitted, the team email goes out through the same Resend account the assessment uses (`RESEND_API_KEY`, `PPA_FROM_EMAIL`). It carries the full EIN, so keep the recipient list to the people who need it. The team view shows whether the CRM write and the email worked for each client.

Optional:

```env
# The booking link for the 45-minute kickoff calendar. Shown inside step 4.
# When a booking on that calendar shows up on the client's contact, step 4 ticks itself.
ONBOARD_KICKOFF_CALENDAR_URL=https://...

# An inbound webhook in the CRM. The portal posts here each time a client finishes a step.
ONBOARD_GHL_WEBHOOK_URL=https://...

# The address client links are built on. Set this to the onboarding subdomain once its DNS record resolves.
# Without it, links use whatever address the request came in on.
ONBOARD_BASE_URL=https://onboarding.strategicvisibility.net
```

Redeploy after changing environment variables.

Turning on Upstash also turns on the PPA's own server-side save, which is the "recommended" mode in the README.

## Connecting the CRM

**1. Create the link when a client pays.** In the "Client Paid" workflow, add a webhook step:

```
POST https://ppa.strategicvisibility.net/api/onboard/create
Header: x-onboard-key: <ONBOARD_ADMIN_KEY>
Body (JSON): { "company": "...", "contactName": "...", "email": "...", "ghlContactId": "..." }
```

The reply is `{ "url": "https://.../onboard/<link>" }`. Save `url` to a contact field and use it in the welcome email and text. Sending the same `ghlContactId` twice returns the same link, so a retry is safe.

**2. Hear about finished steps.** If `ONBOARD_GHL_WEBHOOK_URL` is set, the portal posts this each time a step is finished:

```json
{
  "event": "step_completed",
  "step": "facts",
  "at": "2026-12-22T22:00:00.000Z",
  "portalUrl": "https://.../onboard/<link>",
  "ghlContactId": "...",
  "company": "...",
  "contactName": "...",
  "email": "...",
  "steps": { "facts": { "done": true }, "assessment": { "done": false }, "...": {} },
  "facts": { "legalName": "...", "ein": "...", "...": "..." }
}
```

`facts` is included on the business-facts step only. Other events: `portal_created`, `assessment_opened`. Use these to stop a step's reminders and open the next task.

**3. Tick the kickoff step when a call is booked.** In the workflow that fires on a kickoff booking:

```
POST https://ppa.strategicvisibility.net/api/onboard/event
Header: x-onboard-key: <ONBOARD_ADMIN_KEY>
Body (JSON): { "event": "kickoff_booked", "ghlContactId": "..." }
```

Without this, the client presses "I've booked my call" themselves.

## How the assessment is tied to the client

When a client opens step 2, the portal sets the PPA's session cookie to an id based on their link. The PPA then saves and restores under that id, so the assessment resumes on any device they open the portal from. The step ticks itself when the saved session holds a finished Blueprint. Each client's assessment also uses its own browser storage key, so an older assessment saved in the same browser never gets attached to them.

## Privacy notes

- The business-details form collects the EIN. It is stored server-side, written to the EIN field on the CRM contact, and sent to the CRM webhook if one is set. The team email carries the full number too. It is never sent back to the client's browser in full: the portal shows the last four digits only.
- Anyone holding a client's link can open that client's portal. Links are 32 random characters and are not indexed by search engines.
- Records do not expire. Delete a client's `onboard:client:<link>` key in Upstash to remove one.

## Not in v1

- Photo, video and document uploads
- The project interview
- The access checklist that ticks as each login is verified on the kickoff call
- Signing and payment (those stay in the CRM and redirect here afterward)

## Local testing

```bash
ONBOARD_DEV_MEMORY=1 ONBOARD_ADMIN_KEY=test npm run dev
```

`ONBOARD_DEV_MEMORY=1` keeps records in memory for local testing. Never set it in production.

## Its own subdomain

The portal can run on `onboarding.<domain>` from this same Vercel project. Add the domain to the project in Vercel, add the CNAME record Vercel shows at the DNS host, wait for it to resolve, then set `ONBOARD_BASE_URL` to the new address and redeploy. From then on every new client link, the team view link in emails and the Drive callback use the new address.

- Links already sent on the old address keep working, because both addresses serve the same app.
- On the onboarding subdomain the bare address shows a short "use the link in your welcome email" page instead of the assessment's home page.
- The CRM workflow can keep calling `/api/onboard/start` on either address.

## Removing a test client

The team view has a "Remove" link on every row. Press it twice to remove that client from the portal: their record, their saved assessment and the link to their CRM contact. It does not touch the CRM contact or the Drive folder.

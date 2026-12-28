export const STEP_IDS = ["facts", "assessment", "ready", "kickoff"] as const;
export type StepId = (typeof STEP_IDS)[number];

export const STEP_LABELS: Record<StepId, string> = {
  facts: "Business details",
  assessment: "Positioning assessment",
  ready: "Get ready for your call",
  kickoff: "Book your kickoff call",
};

export type StepState = { done: boolean; at?: string | null };

export const BUSINESS_TYPES = ["LLC", "Corporation", "Partnership", "Sole proprietor"] as const;

export type Facts = {
  legalName: string;
  industry: string;
  businessType: string;
  ein: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  contactName: string;
  title: string;
  businessEmail: string;
  businessPhone: string;
  cellPhone: string;
  website: string;
  facebookPage: string;
  targetAreas: string;
  avoidAreas: string;
  licensed: boolean;
  insured: boolean;
  bonded: boolean;
  licenseNumber: string;
};

export type ClientRecord = {
  token: string;
  company: string;
  contactName: string;
  email: string;
  ghlContactId: string | null;
  createdAt: string;
  updatedAt: string;
  steps: Record<StepId, StepState>;
  facts: Facts | null;
  /** Set the first time the client opens the assessment from the portal. */
  assessmentOpenedAt?: string | null;
  /** Outcome of the last attempt to write the business details to the CRM contact. */
  crm?: { ok: boolean; at: string; error?: string } | null;
  /** The client's Drive folder and project form, created by the Drive automation after step 1. */
  drive?: { requestedAt: string; folderId?: string; formId?: string; readyAt?: string; error?: string } | null;
  /** Outcome of the last team email about the business details. */
  teamEmail?: { sent: boolean; at: string; error?: string } | null;
};

/** What the client's browser is allowed to see. The EIN never goes back out in full. */
export type PublicClient = Omit<ClientRecord, "facts" | "ghlContactId" | "crm" | "teamEmail" | "drive"> & {
  facts: (Omit<Facts, "ein"> & { einLast4: string }) | null;
};

export function emptySteps(): Record<StepId, StepState> {
  return {
    facts: { done: false },
    assessment: { done: false },
    ready: { done: false },
    kickoff: { done: false },
  };
}

/** Brings a stored record up to the current shape, so records saved by an earlier version still load. */
export function normalizeRecord(record: ClientRecord): ClientRecord {
  const stored = (record.steps ?? {}) as Partial<Record<StepId, StepState>>;
  const steps = emptySteps();
  for (const id of STEP_IDS) {
    if (stored[id]?.done) steps[id] = { done: true, at: stored[id]?.at ?? null };
  }
  const facts = record.facts
    ? { ...record.facts, industry: record.facts.industry ?? "", website: record.facts.website ?? "", facebookPage: record.facts.facebookPage ?? "" }
    : null;
  return { ...record, steps, facts };
}

export function toPublic(record: ClientRecord): PublicClient {
  const { facts, ghlContactId: _ghl, crm: _crm, teamEmail: _mail, drive: _drive, ...rest } = record;
  void _ghl; void _crm; void _mail; void _drive;
  if (!facts) return { ...rest, facts: null };
  const { ein, ...safe } = facts;
  return { ...rest, facts: { ...safe, einLast4: ein.slice(-4) } };
}

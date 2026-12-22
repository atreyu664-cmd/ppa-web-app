export const STEP_IDS = ["welcome", "facts", "ready", "kickoff", "assessment"] as const;
export type StepId = (typeof STEP_IDS)[number];

export const STEP_LABELS: Record<StepId, string> = {
  welcome: "Welcome",
  facts: "Business facts",
  ready: "Get ready",
  kickoff: "Book your kickoff call",
  assessment: "Positioning assessment",
};

export type StepState = { done: boolean; at?: string | null };

export const BUSINESS_TYPES = ["LLC", "Corporation", "Partnership", "Sole proprietor"] as const;

export type Facts = {
  legalName: string;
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
  adApprover: string;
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
};

/** What the client's browser is allowed to see. The EIN never goes back out in full. */
export type PublicClient = Omit<ClientRecord, "facts" | "ghlContactId"> & {
  facts: (Omit<Facts, "ein"> & { einLast4: string }) | null;
};

export function emptySteps(): Record<StepId, StepState> {
  return {
    welcome: { done: false },
    facts: { done: false },
    ready: { done: false },
    kickoff: { done: false },
    assessment: { done: false },
  };
}

export function toPublic(record: ClientRecord): PublicClient {
  const { facts, ghlContactId: _ghl, ...rest } = record;
  void _ghl;
  if (!facts) return { ...rest, facts: null };
  const { ein, ...safe } = facts;
  return { ...rest, facts: { ...safe, einLast4: ein.slice(-4) } };
}

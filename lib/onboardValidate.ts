import { BUSINESS_TYPES, type Facts } from "@/lib/onboardTypes";

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function cleanText(value: unknown, max = 200) {
  return text(value, max);
}

/** Returns the cleaned facts, or the list of fields that still need an answer. */
export function validateFacts(input: unknown): { facts: Facts; missing: string[] } {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const einDigits = text(src.ein, 20).replace(/\D/g, "");
  const facts: Facts = {
    legalName: text(src.legalName, 200),
    industry: text(src.industry, 120),
    businessType: text(src.businessType, 40),
    ein: einDigits,
    street: text(src.street, 200),
    city: text(src.city, 100),
    state: text(src.state, 40),
    zip: text(src.zip, 12),
    contactName: text(src.contactName, 120),
    title: text(src.title, 80),
    businessEmail: text(src.businessEmail, 200),
    businessPhone: text(src.businessPhone, 30),
    cellPhone: text(src.cellPhone, 30),
    website: text(src.website, 200),
    facebookPage: text(src.facebookPage, 200),
    photosLink: text(src.photosLink, 300),
    adApprover: text(src.adApprover, 200),
    targetAreas: text(src.targetAreas, 1500),
    avoidAreas: text(src.avoidAreas, 1500),
    licensed: src.licensed === true,
    insured: src.insured === true,
    bonded: src.bonded === true,
    licenseNumber: text(src.licenseNumber, 80),
  };
  const missing: string[] = [];
  if (!facts.legalName) missing.push("legalName");
  if (!facts.industry) missing.push("industry");
  if (!(BUSINESS_TYPES as readonly string[]).includes(facts.businessType)) missing.push("businessType");
  if (facts.ein.length !== 9) missing.push("ein");
  if (!facts.street) missing.push("street");
  if (!facts.city) missing.push("city");
  if (!facts.state) missing.push("state");
  if (!/^\d{5}(-?\d{4})?$/.test(facts.zip)) missing.push("zip");
  if (!facts.contactName) missing.push("contactName");
  if (!facts.title) missing.push("title");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(facts.businessEmail)) missing.push("businessEmail");
  if (facts.businessPhone.replace(/\D/g, "").length < 10) missing.push("businessPhone");
  if (facts.cellPhone.replace(/\D/g, "").length < 10) missing.push("cellPhone");
  if (!facts.targetAreas) missing.push("targetAreas");
  return { facts, missing };
}

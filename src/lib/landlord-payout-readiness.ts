/**
 * Landlord payout readiness — the checks every student payment to a landlord must pass
 * (NSFAS / bursary / funder releases, full-year payment plans, and self-paying rent).
 *
 * The rules themselves live in the database (_landlord_payout_blockers + the
 * trg_pay_release_landlord_gate trigger on pay_authorizations), so no screen or role can
 * release money to a landlord who is not ready. This file only mirrors the list for help
 * text and turns the blockers into plain sentences.
 */

export type PayoutBlocker = { code: string; message: string };

/** Documents a landlord must have approved (and unexpired) before any payout. */
export const LANDLORD_PAYOUT_DOCUMENTS = [
  { docType: "company_registration", label: "Company registration document" },
  { docType: "id_document", label: "Director / owner ID document" },
  { docType: "bank_confirmation", label: "Bank confirmation letter" },
] as const;

/** Everything the gate checks, in the order a landlord would fix them. */
export const LANDLORD_PAYOUT_CHECKS = [
  "Registered payee with a bank account verified by Grow-Link finance",
  "Landlord verification approved",
  ...LANDLORD_PAYOUT_DOCUMENTS.map((d) => `${d.label} approved and not expired`),
  "Residence accredited, and its accreditation not expired",
] as const;

export const isPayoutReady = (blockers: PayoutBlocker[] | null | undefined) =>
  Array.isArray(blockers) && blockers.length === 0;

/** One sentence explaining why a payment is held. */
export function payoutHeldMessage(blockers: PayoutBlocker[], what = "This payment") {
  if (blockers.length === 0) return "";
  const list = blockers.map((b) => b.message).join("; ");
  return `${what} is held in escrow until the landlord is ready to be paid: ${list}.`;
}

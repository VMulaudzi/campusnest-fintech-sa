import { describe, expect, it } from "vitest";
import {
  EMPTY_OPPORTUNITY_DRAFT,
  opportunityReviewState,
  validateOpportunityDraft,
  validateRejectionNote,
} from "@/lib/alumni-office";

const draft = (over = {}) => ({ ...EMPTY_OPPORTUNITY_DRAFT, title: "Graduate internship", application_url: "https://acme.co.za/jobs/123", ...over });

describe("partner and university opportunity review states", () => {
  it("a partner submission waiting for the university is pending, never live", () => {
    expect(opportunityReviewState({ is_active: true, review_status: "pending" })).toBe("pending");
  });
  it("a rejected partner submission is not live", () => {
    expect(opportunityReviewState({ is_active: true, review_status: "rejected" })).toBe("rejected");
  });
  it("an approved partner submission is live when active", () => {
    expect(opportunityReviewState({ is_active: true, review_status: "approved" })).toBe("live");
  });
  it("a university post (no review needed) is live when active", () => {
    expect(opportunityReviewState({ is_active: true, review_status: null })).toBe("live");
  });
  it("a hidden university post is hidden", () => {
    expect(opportunityReviewState({ is_active: false, review_status: null })).toBe("hidden");
  });
});

describe("opportunity form rules", () => {
  it("accepts a titled post with a real apply link", () => {
    expect(validateOpportunityDraft(draft(), "2026-10-27")).toBeNull();
  });
  it("requires an apply link starting with https://", () => {
    expect(validateOpportunityDraft(draft({ application_url: "acme.co.za" }), "2026-10-27")).not.toBeNull();
  });
  it("rejects a closing date in the past", () => {
    expect(validateOpportunityDraft(draft({ closes_at: "2026-10-26" }), "2026-10-27")).not.toBeNull();
  });
  it("allows a closing date of today", () => {
    expect(validateOpportunityDraft(draft({ closes_at: "2026-10-27" }), "2026-10-27")).toBeNull();
  });
  it("a rejection must give the partner a reason", () => {
    expect(validateRejectionNote("  ")).not.toBeNull();
    expect(validateRejectionNote("Link goes to the home page")).toBeNull();
  });
});

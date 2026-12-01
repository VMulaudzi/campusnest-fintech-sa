import { describe, expect, it } from "vitest";
import { companyDocUploaderIds, docBelongsToBuildings } from "@/lib/compliance-doc-scope";

const SAMVUNI = "bc88b66e-d9b8-4f66-9448-1a4db281c8a9";
const FULO = "76ffeab8-f3d7-42b2-a03c-bd6fdc7cc02d";
const SAMVUNI_OWNER = "3df1a1a2-754d-4cdd-8795-c607a83c5434";
const TAR_OWNER = "9d313aca-180c-45de-ae9f-67f7ba5a1e16";

describe("docBelongsToBuildings", () => {
  it("hides another landlord's company documents when one building is opened", () => {
    expect(docBelongsToBuildings({ accommodation_id: null, user_id: TAR_OWNER }, [SAMVUNI], [SAMVUNI_OWNER])).toBe(false);
  });

  it("hides documents filed against another residence", () => {
    expect(docBelongsToBuildings({ accommodation_id: FULO, user_id: TAR_OWNER }, [SAMVUNI], [SAMVUNI_OWNER])).toBe(false);
  });

  it("shows the opened building's own documents and its landlord's company documents", () => {
    expect(docBelongsToBuildings({ accommodation_id: SAMVUNI, user_id: "x" }, [SAMVUNI], [SAMVUNI_OWNER])).toBe(true);
    expect(docBelongsToBuildings({ accommodation_id: null, user_id: SAMVUNI_OWNER }, [SAMVUNI], [SAMVUNI_OWNER])).toBe(true);
  });
});

describe("companyDocUploaderIds", () => {
  const RES_MANAGER = "11111111-1111-4111-8111-111111111111";
  const EMAIL_LANDLORD = "22222222-2222-4222-8222-222222222222";
  const OTHER = "33333333-3333-4333-8333-333333333333";

  it("includes the owner, email-linked landlord and the owner's active team, never other landlords", () => {
    const ids = companyDocUploaderIds({
      buildings: [{ owner_user_id: SAMVUNI_OWNER, contact_email: "Samvuni@Example.com " }],
      viewerId: null,
      viewerSeesAll: true,
      teamMembers: [
        { owner_user_id: SAMVUNI_OWNER, member_user_id: RES_MANAGER },
        { owner_user_id: TAR_OWNER, member_user_id: OTHER },
      ],
      emailAccounts: [{ id: EMAIL_LANDLORD, email: "samvuni@example.com" }],
    });
    expect(ids).toContain(SAMVUNI_OWNER);
    expect(ids).toContain(RES_MANAGER);
    expect(ids).toContain(EMAIL_LANDLORD);
    expect(ids).not.toContain(OTHER);
    expect(ids).not.toContain(TAR_OWNER);
  });

  it("keeps a landlord's own uploads visible, but not a super admin's", () => {
    const base = { buildings: [{ owner_user_id: SAMVUNI_OWNER }], teamMembers: [], emailAccounts: [] };
    expect(companyDocUploaderIds({ ...base, viewerId: OTHER, viewerSeesAll: false })).toContain(OTHER);
    expect(companyDocUploaderIds({ ...base, viewerId: OTHER, viewerSeesAll: true })).not.toContain(OTHER);
  });
});

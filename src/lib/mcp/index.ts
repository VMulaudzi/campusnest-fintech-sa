import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listMaintenanceRequests from "./tools/list-maintenance-requests";
import createMaintenanceRequest from "./tools/create-maintenance-request";
import listApplications from "./tools/list-applications";
import listAllocations from "./tools/list-allocations";
import listAccommodations from "./tools/list-accommodations";
import searchOpportunities from "./tools/search-opportunities";

const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "grow-student-link",
  title: "Grow-Student Link",
  version: "0.1.0",
  instructions:
    "Tools for Grow-Link student housing, fund management and Nexus opportunities. Every tool acts as the signed-in user, so results are limited to what that person may see. Use `list_accommodations` to resolve a residence id before logging maintenance.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listMaintenanceRequests,
    createMaintenanceRequest,
    listApplications,
    listAllocations,
    listAccommodations,
    searchOpportunities,
  ],
});

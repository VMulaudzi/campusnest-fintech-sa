import type { AppRole } from "@/lib/rbac";

/**
 * One-click permission bundles. Applying a preset grants every role it lists and
 * removes any other console role, so a user ends up with exactly that access.
 * `student` is a persona rather than console access, so presets never touch it.
 */
export type PresetKey = "staff" | "institution" | "provider" | "funder" | "employer";

export type RolePreset = {
  key: PresetKey;
  label: string;
  description: string;
  roles: AppRole[];
};

export const PRESETS: RolePreset[] = [
  {
    key: "staff",
    label: "Grow-Link staff",
    description: "Operations manager with campus and finance access.",
    roles: ["manager", "campus_admin", "finance_officer"],
  },
  {
    key: "institution",
    label: "Institution",
    description: "University staff view of their students and residences.",
    roles: ["university_staff"],
  },
  {
    key: "provider",
    label: "Accommodation provider",
    description: "Manage their own residences, rooms and maintenance.",
    roles: ["accommodation_provider"],
  },
  {
    key: "funder",
    label: "Bursary funder",
    description: "Bursaries, disbursements and funder dashboard.",
    roles: ["funder"],
  },
  {
    key: "employer",
    label: "Employer",
    description: "Post and manage Nexus opportunities.",
    roles: ["employer"],
  },
];

/** Console roles a preset is allowed to clear — never the base student persona. */
export const PRESET_MANAGED: AppRole[] = [
  "manager",
  "campus_admin",
  "finance_officer",
  "university_staff",
  "accommodation_provider",
  "funder",
  "employer",
];

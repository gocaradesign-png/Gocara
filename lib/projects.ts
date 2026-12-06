import type { Project } from "@/lib/domain";

export type { Project } from "@/lib/domain";

// Temporary display data for the Phase 1 shell. Persistence belongs to a later phase.
export const sampleProjects: Project[] = [
  { id: "northstar", name: "Northstar Studio", initial: "N", type: "WEBSITE", status: "In progress", updated: "Edited 2 hours ago", tone: "lilac" },
  { id: "sunday-market", name: "Sunday Market", initial: "S", type: "MOBILE APP", status: "Draft", updated: "Edited yesterday", tone: "peach" },
  { id: "fieldnotes", name: "Fieldnotes", initial: "F", type: "WEBSITE", status: "Draft", updated: "Edited Oct 8", tone: "mint" },
];

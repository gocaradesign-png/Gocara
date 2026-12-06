export type ProjectType = "WEBSITE" | "MOBILE APP";
export type ProjectStatus = "In progress" | "Draft" | "Archived";
export type ProjectTone = "lilac" | "peach" | "mint";

export interface Project {
  id: string;
  name: string;
  initial: string;
  type: ProjectType;
  status: ProjectStatus;
  updated: string;
  tone: ProjectTone;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  ownerId?: string;
  tags?: string[];
}

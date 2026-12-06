import type { DatabaseSchema } from "./schema.ts";

export const DEMO_USER_ID = "user-demo-northstar";
export const DEMO_USER_EMAIL = "demo@gocara.design";
export const DEMO_USER_PASSWORD_HASH =
  "pbkdf2$sha256$100000$a5ac18501084dc3d20d68d48ad82b8ab$96d9198439c3b8815f5868e6991db0cd1e9d5bfd7eecd97ea1c542af5902d435";

export function seedDemoData(schema: DatabaseSchema): DatabaseSchema {
  const result: DatabaseSchema = structuredClone(schema);

  // 1. Ensure Demo User exists
  const hasDemoUser = result.users.some((u) => u.id === DEMO_USER_ID || u.email.toLowerCase() === DEMO_USER_EMAIL);
  if (!hasDemoUser) {
    result.users.push({
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: "Demo Designer",
      avatarUrl: undefined,
      createdAt: "2026-01-01T00:00:00.000Z",
      passwordHash: DEMO_USER_PASSWORD_HASH,
      isGuest: false,
    });
  }

  // 2. Ensure Sample Projects exist
  const sampleProjects = [
    {
      id: "northstar",
      name: "Northstar Studio",
      initial: "N",
      type: "WEBSITE" as const,
      status: "In progress" as const,
      updated: "Edited 2 hours ago",
      tone: "lilac" as const,
      description: "Design-led software and digital brand studio.",
      ownerId: DEMO_USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T02:00:00.000Z",
    },
    {
      id: "sunday-market",
      name: "Sunday Market",
      initial: "S",
      type: "MOBILE APP" as const,
      status: "Draft" as const,
      updated: "Edited yesterday",
      tone: "peach" as const,
      description: "Direct-from-producer grocery experience.",
      ownerId: DEMO_USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "fieldnotes",
      name: "Fieldnotes",
      initial: "F",
      type: "WEBSITE" as const,
      status: "Draft" as const,
      updated: "Edited Oct 8",
      tone: "mint" as const,
      description: "Longform publication for architecture and landscape design.",
      ownerId: DEMO_USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  for (const project of sampleProjects) {
    if (!result.projects.some((p) => p.id === project.id)) {
      result.projects.push(project);
    }
  }

  // 3. Initial Northstar Editor Document
  if (!result.editorDocuments.some((d) => d.id === "doc-northstar")) {
    result.editorDocuments.push({
      id: "doc-northstar",
      projectId: "northstar",
      width: 800,
      height: 600,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: "heading",
          type: "text",
          text: "Northstar Studio",
          x: 40,
          y: 40,
          width: 320,
          height: 48,
          fontSize: 32,
          fontWeight: 700,
          color: "#1f2d28",
        },
      ],
      sourceDesignInputId: "local-screenshot-123",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  }

  return result;
}

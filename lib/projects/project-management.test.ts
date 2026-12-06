import { test } from "node:test";
import assert from "node:assert/strict";
import { GocaraDatabase, MemoryStorageAdapter, seedDemoData, INITIAL_DATABASE_SCHEMA } from "../db/index.ts";
import { ProjectService } from "./service.ts";

function createIsolatedService(): ProjectService {
  const adapter = new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA));
  const db = new GocaraDatabase(adapter);
  return new ProjectService(db);
}

test("ProjectService creates projects with valid defaults and baseline editor documents", async () => {
  const service = createIsolatedService();

  const project = await service.createProject({
    name: "Mobile Banking App",
    type: "MOBILE APP",
    description: "Financial dashboard redesign",
    ownerId: "usr-fintech-1",
  });

  assert.ok(project.id.startsWith("mobile-banking-app-"));
  assert.equal(project.name, "Mobile Banking App");
  assert.equal(project.type, "MOBILE APP");
  assert.equal(project.status, "Draft");
  assert.equal(project.ownerId, "usr-fintech-1");

  // Verify baseline editor document was initialized
  const fetched = await service.getProject(project.id);
  assert.ok(fetched !== null);
  assert.equal(fetched.project.name, "Mobile Banking App");
  assert.ok(fetched.document !== undefined);
  assert.equal(fetched.document.width, 800);
  assert.equal(fetched.document.height, 600);
  assert.equal(fetched.document.elements[0]?.text, "Mobile Banking App");
});

test("ProjectService rejects project creation with empty name", async () => {
  const service = createIsolatedService();

  await assert.rejects(
    async () => {
      await service.createProject({
        name: "   ",
        type: "WEBSITE",
      });
    },
    /Project name is required/,
  );
});

test("ProjectService updates project fields while preserving identity", async () => {
  const service = createIsolatedService();

  const project = await service.createProject({
    name: "Initial Name",
    type: "WEBSITE",
  });

  const updated = await service.updateProject(project.id, {
    name: "Updated Name",
    tone: "peach",
    status: "In progress",
    description: "New description",
  });

  assert.ok(updated !== null);
  assert.equal(updated.id, project.id);
  assert.equal(updated.name, "Updated Name");
  assert.equal(updated.tone, "peach");
  assert.equal(updated.status, "In progress");
  assert.equal(updated.description, "New description");
});

test("ProjectService safely archives and deletes projects", async () => {
  const service = createIsolatedService();

  const project = await service.createProject({
    name: "To Archive",
    type: "WEBSITE",
  });

  // Archive only
  const archived = await service.deleteProject(project.id, true);
  assert.equal(archived, true);

  const afterArchive = await service.getProject(project.id);
  assert.ok(afterArchive !== null);
  assert.equal(afterArchive.project.status, "Archived");

  // Hard delete
  const deleted = await service.deleteProject(project.id, false);
  assert.equal(deleted, true);

  const afterDelete = await service.getProject(project.id);
  assert.equal(afterDelete, null);
});

test("ProjectService duplicates project and clones its editor document", async () => {
  const service = createIsolatedService();

  const source = await service.createProject({
    name: "Landing Page",
    type: "WEBSITE",
    description: "Marketing landing page",
  });

  const duplicate = await service.duplicateProject(source.id);

  assert.notEqual(duplicate.id, source.id);
  assert.equal(duplicate.name, "Landing Page (Copy)");
  assert.equal(duplicate.type, "WEBSITE");
  assert.equal(duplicate.status, "Draft");

  // Verify cloned editor document
  const clonedData = await service.getProject(duplicate.id);
  assert.ok(clonedData !== null);
  assert.ok(clonedData.document !== undefined);
  assert.equal(clonedData.document.id, `doc-${duplicate.id}`);
});

test("ProjectService filters, searches, and sorts projects accurately", async () => {
  const service = createIsolatedService();

  await service.createProject({
    name: "Beta Dashboard",
    type: "WEBSITE",
    status: "In progress",
    description: "SaaS metrics",
  });

  await service.createProject({
    name: "Alpha Mobile App",
    type: "MOBILE APP",
    status: "Draft",
    description: "Customer portal",
  });

  await service.createProject({
    name: "Gamma Old Site",
    type: "WEBSITE",
    status: "Archived",
    description: "Legacy documentation",
  });

  // Filter by type
  const mobileOnly = await service.listProjects({ type: "MOBILE APP" });
  assert.ok(mobileOnly.every((p) => p.type === "MOBILE APP"));
  assert.ok(mobileOnly.some((p) => p.name === "Alpha Mobile App"));

  // Filter by active status (excludes archived)
  const activeOnly = await service.listProjects({ status: "active" });
  assert.ok(activeOnly.every((p) => p.status !== "Archived"));
  assert.ok(!activeOnly.some((p) => p.name === "Gamma Old Site"));

  // Search by query
  const searchResults = await service.listProjects({ search: "metrics" });
  assert.equal(searchResults.length, 1);
  assert.equal(searchResults[0]?.name, "Beta Dashboard");

  // Sort by name
  const sortedByName = await service.listProjects({ sortBy: "name" });
  const names = sortedByName.map((p) => p.name);
  const isSorted = names.slice().sort().every((val, idx) => val === names[idx]);
  assert.equal(isSorted, true);
});

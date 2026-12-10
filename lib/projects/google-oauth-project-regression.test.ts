import { test } from "node:test";
import assert from "node:assert/strict";
import { AuthService } from "../auth/service.ts";
import { InMemoryUserStore } from "../auth/store.ts";
import {
  GocaraDatabase,
  INITIAL_DATABASE_SCHEMA,
  MemoryStorageAdapter,
  seedDemoData,
} from "../db/index.ts";
import { ProjectService } from "./service.ts";
import {
  findAccessibleCookieProject,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieValue,
  serializeWorkspaceProjectsCookie,
  upsertProjectInCookieList,
} from "./workspace-cookie.ts";

function createIsolatedRuntime() {
  const adapter = new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA));
  const db = new GocaraDatabase(adapter);
  const userStore = new InMemoryUserStore(db.users);
  const auth = new AuthService(userStore);
  const projects = new ProjectService(db);
  return { db, auth, projects };
}

test("Regression: Google OAuth user creates project in one serverless instance and opens it in another", async () => {
  // Instance 1 (/api/auth/google/callback): Google user logs in and gets signed session token
  const instanceAuthCallback = createIsolatedRuntime();
  const oauthLogin = await instanceAuthCallback.auth.signInWithVerifiedOAuth({
    email: "google.creator@gmail.com",
    name: "Google Creator",
    provider: "google",
    providerAccountId: "112233445566",
  });

  assert.equal(oauthLogin.status, "authenticated");
  if (oauthLogin.status !== "authenticated") return;
  assert.equal(oauthLogin.user.id, "user-google-112233445566");

  // Instance 2 (/api/projects POST): Fresh serverless runtime verifies session & creates "Website" project
  const instanceCreateApi = createIsolatedRuntime();
  const sessionInCreateApi = await instanceCreateApi.auth.verifySession(oauthLogin.sessionToken);
  assert.ok(sessionInCreateApi !== null, "Valid HMAC session must verify on fresh serverless instance");
  assert.equal(sessionInCreateApi.user.id, oauthLogin.user.id);

  const created = await instanceCreateApi.projects.createProject({
    name: "Website",
    type: "WEBSITE",
    ownerId: sessionInCreateApi.user.id,
  });
  assert.ok(created.id.startsWith("website-"));
  assert.equal(created.ownerId, oauthLogin.user.id);

  const cookieToken = await serializeWorkspaceProjectsCookie(
    upsertProjectInCookieList([], created),
  );

  // Instance 3 (/projects/[projectId] page): Fresh serverless runtime lacks the project in its own DB
  const instanceProjectPage = createIsolatedRuntime();
  assert.equal(await instanceProjectPage.projects.getProject(created.id), null);

  const sessionInPage = await instanceProjectPage.auth.verifySession(oauthLogin.sessionToken);
  assert.ok(sessionInPage !== null);

  const cookieProjects = await readWorkspaceProjectsFromCookieValue(cookieToken);
  const ownedCookieProject = findAccessibleCookieProject(
    cookieProjects,
    created.id,
    sessionInPage.user.id,
  );
  assert.ok(ownedCookieProject !== null, "Signed cookie must restore owned project across instances");

  await instanceProjectPage.projects.ensureProjectExists(ownedCookieProject);
  const loaded = await instanceProjectPage.projects.getProject(created.id);
  assert.ok(loaded !== null, "Rehydrated project must load instead of showing Project unavailable");
  assert.equal(loaded.project.id, created.id);
  assert.equal(loaded.project.name, "Website");
  assert.equal(loaded.project.ownerId, oauthLogin.user.id);
  assert.ok(isProjectAccessibleToUser(loaded.project, sessionInPage.user.id));
  assert.ok(loaded.document !== undefined);

  // Ownership check blocks a different Google user from accessing or restoring the private project
  assert.equal(
    findAccessibleCookieProject(cookieProjects, created.id, "user-google-different-user"),
    null,
  );
  assert.equal(isProjectAccessibleToUser(loaded.project, "user-google-different-user"), false);

  // Tampered workspace cookie must be rejected
  assert.deepEqual(await readWorkspaceProjectsFromCookieValue(`${cookieToken}tampered`), []);

  // Re-login on a cold instance with same Google `sub` yields the same deterministic ownerId
  const coldReloginInstance = createIsolatedRuntime();
  const relogin = await coldReloginInstance.auth.signInWithVerifiedOAuth({
    email: "google.creator@gmail.com",
    name: "Google Creator",
    provider: "google",
    providerAccountId: "112233445566",
  });
  assert.equal(relogin.status, "authenticated");
  if (relogin.status === "authenticated") {
    assert.equal(relogin.user.id, oauthLogin.user.id);
  }
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEmail, validatePassword } from "./service.ts";
import { AuthService } from "./service.ts";
import { InMemoryUserStore } from "./store.ts";

describe("Social Auth & Login Suite Verification", () => {
  it("should enforce strict client and server email format checks", () => {
    // Valid emails
    assert.equal(validateEmail("designer@company.com").ok, true);
    assert.equal(validateEmail("alex.rivera@designlab.io").ok, true);
    assert.equal(validateEmail("google.designer@gocara.design").ok, true);

    // Invalid emails
    assert.equal(validateEmail("").ok, false);
    assert.equal(validateEmail("not-an-email").ok, false);
    assert.equal(validateEmail("user@domain").ok, false);
    assert.equal(validateEmail("   ").ok, false);
  });

  it("should enforce minimum 8 characters for passwords", () => {
    // Valid passwords
    assert.equal(validatePassword("password123").ok, true);
    assert.equal(validatePassword("12345678").ok, true);
    assert.equal(validatePassword("SecurePass2026!").ok, true);

    // Invalid passwords
    assert.equal(validatePassword("").ok, false);
    assert.equal(validatePassword("short").ok, false);
    assert.equal(validatePassword("1234567").ok, false);
  });

  it("should reject guest bypass authentication attempts", async () => {
    const store = new InMemoryUserStore();
    const service = new AuthService(store);

    const guestResult = await service.signIn({ isGuest: true });
    assert.equal(guestResult.status, "unauthenticated");
  });

  it("should allow multi-provider user profiles to register and authenticate", async () => {
    const store = new InMemoryUserStore();
    const service = new AuthService(store);

    const providers = ["google", "figma", "github", "apple", "x"];

    for (const provider of providers) {
      const email = `${provider}.designer@gocara.design`;
      const password = `Social${provider}Pass123!`;
      const name = `${provider.toUpperCase()} Designer`;

      const signup = await service.signUp({ email, password, name });
      assert.equal(signup.status, "authenticated", `Signup failed for ${provider}`);
      assert.equal(signup.user.email, email);
      assert.equal(signup.user.name, name);

      const signin = await service.signIn({ email, password });
      assert.equal(signin.status, "authenticated", `Signin failed for ${provider}`);
      assert.equal(signin.user.email, email);
    }
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { FAQ_ITEMS } from "./faq-content.ts";

describe("FAQ Content Verification", () => {
  it("should contain exactly 5 foundational architectural questions", () => {
    assert.equal(FAQ_ITEMS.length, 5);
  });

  it("should cover all 5 required topic categories", () => {
    const categories = new Set(FAQ_ITEMS.map((item) => item.category));
    assert.ok(categories.has("architecture"));
    assert.ok(categories.has("figma"));
    assert.ok(categories.has("ai-scoring"));
    assert.ok(categories.has("code-export"));
    assert.ok(categories.has("security"));
  });

  it("should have complete questions, answers, and highlights", () => {
    for (const item of FAQ_ITEMS) {
      assert.ok(item.id.startsWith("faq-"), `Invalid FAQ ID: ${item.id}`);
      assert.ok(item.categoryLabel.length > 0, `Missing category label: ${item.id}`);
      assert.ok(item.question.endsWith("?"), `Question must end with question mark: ${item.question}`);
      assert.ok(item.answer.length > 50, `Answer too short for FAQ item: ${item.id}`);
      assert.ok(typeof item.keyHighlight === "string" && item.keyHighlight.length > 10, `Missing highlight for: ${item.id}`);
    }
  });

  it("should clearly communicate truthful Figma synchronization", () => {
    const figmaFaq = FAQ_ITEMS.find((item) => item.category === "figma");
    assert.ok(figmaFaq, "Figma FAQ item must exist");
    assert.ok(
      figmaFaq.answer.includes("Never") && figmaFaq.answer.includes("deferred-sync"),
      "Figma FAQ must clarify deferred truthful synchronization"
    );
    assert.ok(
      figmaFaq.answer.includes("Ctrl+Z") || figmaFaq.answer.includes("revert"),
      "Figma FAQ must clarify undo safety"
    );
  });

  it("should clearly communicate SSRF defense and IP isolation", () => {
    const secFaq = FAQ_ITEMS.find((item) => item.category === "security");
    assert.ok(secFaq, "Security FAQ item must exist");
    assert.ok(secFaq.answer.includes("SSRF"), "Security FAQ must mention SSRF firewall");
    assert.ok(secFaq.answer.includes("127.0.0.1"), "Security FAQ must mention loopback blocking");
    assert.ok(secFaq.answer.includes("169.254.169.254"), "Security FAQ must mention cloud metadata protection");
  });
});

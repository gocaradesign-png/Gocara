"use client";

import { useState } from "react";
import { FAQ_ITEMS } from "@/lib/faq/faq-content";

interface Props {
  defaultCategory?: string;
}

export function FaqAccordion({ defaultCategory = "all" }: Props) {
  const [selectedCategory, setSelectedCategory] = useState<string>(defaultCategory);
  const [expandedId, setExpandedId] = useState<string | null>(FAQ_ITEMS[0]?.id || null);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredItems = FAQ_ITEMS.filter((item) => {
    const matchesCategory = selectedCategory === "all" || item.category === selectedCategory;
    const matchesSearch =
      searchQuery.trim() === "" ||
      item.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.answer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const categories = [
    { id: "all", label: "All Questions" },
    { id: "architecture", label: "Product" },
    { id: "figma", label: "Figma Sync" },
    { id: "ai-scoring", label: "AI Scoring" },
    { id: "code-export", label: "Code Handoff" },
    { id: "security", label: "Security" },
  ];

  return (
    <div className="faq-accordion-container" style={{ width: "100%" }}>
      {/* Category and Search Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px", marginBottom: "20px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }} role="tablist" aria-label="FAQ categories">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                fontSize: "13px",
                fontWeight: 500,
                padding: "8px 14px",
                borderRadius: "8px",
                border: selectedCategory === cat.id ? "1px solid #111622" : "1px solid #e6e3da",
                cursor: "pointer",
                background: selectedCategory === cat.id ? "#111622" : "#ffffff",
                color: selectedCategory === cat.id ? "#ffffff" : "#3c4453",
                transition: "background-color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), color 160ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div style={{ minWidth: "240px", flex: "1", maxWidth: "340px" }}>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search questions…"
            style={{
              width: "100%",
              padding: "10px 14px",
              fontSize: "14px",
              borderRadius: "10px",
              border: "1px solid #e6e3da",
              background: "#ffffff",
              color: "#111622",
              outline: "none",
            }}
          />
        </div>
      </div>

      {/* Accordion List */}
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {filteredItems.map((item) => {
          const isOpen = expandedId === item.id;
          return (
            <div
              key={item.id}
              className="luxury-card"
              style={{
                borderRadius: "14px",
                overflow: "hidden",
                border: isOpen ? "1px solid #111622" : "1px solid #e6e3da",
                background: "#ffffff",
                transition: "border-color 0.2s ease",
              }}
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : item.id)}
                aria-expanded={isOpen}
                aria-controls={`faq-answer-${item.id}`}
                id={`faq-btn-${item.id}`}
                style={{
                  width: "100%",
                  padding: "18px 20px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: isOpen ? "#fcfbf7" : "#ffffff",
                  border: "none",
                  cursor: "pointer",
                  textAlign: "left",
                  color: "#111622",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "12px", fontWeight: 700, color: "#111622", background: "#f7f5ed", border: "1px solid #e6e3da", padding: "3px 9px", borderRadius: "6px" }}>
                    {item.categoryLabel}
                  </span>
                  <strong style={{ fontSize: "16px", fontWeight: 600, color: "#111622" }}>{item.question}</strong>
                </div>
                <span style={{ fontSize: "18px", color: "#111622", fontWeight: 600, marginLeft: "12px" }}>
                  {isOpen ? "−" : "+"}
                </span>
              </button>

              {isOpen && (
                <div
                  id={`faq-answer-${item.id}`}
                  role="region"
                  aria-labelledby={`faq-btn-${item.id}`}
                  style={{
                    padding: "0 20px 20px 20px",
                    background: "#fcfbf7",
                    fontSize: "14px",
                    lineHeight: "1.65",
                    color: "#3c4453",
                    borderTop: "1px solid #e6e3da",
                  }}
                >
                  <p style={{ margin: "14px 0 12px" }}>{item.answer}</p>
                  {item.keyHighlight && (
                    <div
                      style={{
                        background: "#f7f5ed",
                        borderLeft: "3px solid #111622",
                        padding: "10px 14px",
                        borderRadius: "0 6px 6px 0",
                        fontSize: "13px",
                        color: "#111622",
                        fontWeight: 600,
                      }}
                    >
                      {item.keyHighlight}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filteredItems.length === 0 && (
          <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8", fontSize: "15px" }}>
            No questions matched your search criteria. Try a different keyword or reset filters.
          </div>
        )}
      </div>
    </div>
  );
}

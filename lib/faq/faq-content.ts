export interface FaqItem {
  id: string;
  category: "architecture" | "figma" | "ai-scoring" | "code-export" | "security";
  categoryLabel: string;
  question: string;
  answer: string;
  keyHighlight?: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "faq-diff-figma",
    category: "architecture",
    categoryLabel: "Product & Architecture",
    question: "How does Gocara differ from traditional tools like Figma or Framer?",
    answer: "Figma is a general-purpose vector canvas for creating raw UI mockups, and Framer is a visual site builder. Gocara operates as a specialized UX intelligence and mutation engine on top of your existing workflows. It analyzes visual balance, predicts user attention, detects WCAG contrast failures, and provides a two-way sync bridge to mutate Figma canvas nodes while generating clean React TSX components.",
    keyHighlight: "Gocara complements Figma with predictive cognitive simulation and production code handoff.",
  },
  {
    id: "faq-figma-permission",
    category: "figma",
    categoryLabel: "Figma Synchronization",
    question: "Does Gocara modify my original Figma file without permission?",
    answer: "Never. Gocara strictly operates on a truthful deferred-sync model. No writes are ever made to your Figma document without your explicit review and acceptance. When you choose to sync, Gocara computes an exact node diff and provides a secure 6-character code. You open the official Gocara Bridge Plugin inside Figma, review every property change, and click 'Review & Accept'. All changes are committed as a single atomic transaction that can be reverted immediately with Ctrl+Z / Cmd+Z.",
    keyHighlight: "Zero surprise writes. All mutations require explicit designer review and retain 1-click undo history.",
  },
  {
    id: "faq-ai-scoring",
    category: "ai-scoring",
    categoryLabel: "AI Scoring & Simulation",
    question: "How does the AI calculate the UX and visual clarity score?",
    answer: "Gocara's Intelligence Engine evaluates 8 core UX pillars: Color & Contrast (WCAG 2.1 compliance), Minimum Tap Targets (44px touch envelopes), Visual Hierarchy, Alignment, Spacing, Typography, Accessibility, and Cognitive Saliency. Saliency is calculated using a multi-factor synthetic attention model that computes focal heat from CTA prominence, contrast weight, spatial reading gravity (F-pattern), and typography scale.",
    keyHighlight: "Deterministic, evidence-based scoring rooted in proven W3C and cognitive ergonomics research.",
  },
  {
    id: "faq-code-production",
    category: "code-export",
    categoryLabel: "Developer Handoff",
    question: "Can developers directly use the exported React/Tailwind code in production?",
    answer: "Yes. Gocara's code generator is deterministic and generates semantic HTML5 elements, modular CSS3 rules, and modern React 19 TSX components with accessible ARIA tags and escaped text strings. It avoids framework lock-in and exports structured design tokens (colors, typography, spacing) that map cleanly to your existing Tailwind CSS or design system configurations.",
    keyHighlight: "Production-ready, deterministic React TSX without proprietary runtime dependencies.",
  },
  {
    id: "faq-ssrf-security",
    category: "security",
    categoryLabel: "Enterprise Security",
    question: "Is our internal or staging URL safe during website capture?",
    answer: "Yes. Gocara includes a multi-layered production SSRF (Server-Side Request Forgery) firewall. It strictly validates all target URLs, blocks loopbacks (127.0.0.1, localhost), disallows private RFC 1918 subnets (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), cloud metadata services (169.254.169.254), non-standard protocols (file://, gopher://), and restricted internal ports. In-memory sliding window rate limiters protect capture and audit pipelines from abuse.",
    keyHighlight: "Enterprise-grade SSRF defense and strict private subnet isolation.",
  },
];

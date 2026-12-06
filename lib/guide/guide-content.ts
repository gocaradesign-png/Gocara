export interface GuideStep {
  stepNumber: number;
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  summary: string;
  keyPoints: string[];
  tips: string;
}

export const GUIDE_STEPS: GuideStep[] = [
  {
    stepNumber: 1,
    id: "capture-ingest",
    badge: "Step 1",
    title: "Capture & Ingest Any Design",
    subtitle: "Lossless multi-viewport website captures & direct Figma frame imports",
    summary: "Ingest your designs into Gocara in seconds without configuring heavy harness dependencies. Paste a public website URL for multi-viewport snapshotting (Desktop 1280x800, Tablet 820x1000, Mobile 390x844) or connect a Figma frame link.",
    keyPoints: [
      "Strict SSRF Protection: Blocks loopbacks, cloud metadata (169.254.169.254), and private RFC1918 subnets.",
      "Deterministic Viewport Emulation: High-DPI device pixel ratios with zero aspect ratio distortion.",
      "Figma Node ID Preservation: Preserves stable node identities across all converted elements.",
    ],
    tips: "Pro-tip: You can run website batch captures to audit up to 10 subpages simultaneously.",
  },
  {
    stepNumber: 2,
    id: "predictive-audit",
    badge: "Step 2",
    title: "Predictive UX Audit & Cognitive Saliency",
    subtitle: "0–100 benchmark scoring, WCAG accessibility checks, and visual attention heatmaps",
    summary: "Gocara's Intelligence Engine measures your design against 8 core UX pillars: Color & Contrast, Minimum Tap Targets, Visual Hierarchy, Alignment, Spacing, Typography, Accessibility, and Cognitive Clarity.",
    keyPoints: [
      "Synthetic User Simulation: Visualizes warm (dominant fixation) vs cold (low engagement) gaze zones.",
      "Audited Evidence Coordinates: Pinpoints exact bounding box locations and CSS violations.",
      "Actionable Recommendations: Clear explanations detailing why each friction point hurts conversion.",
    ],
    tips: "Pro-tip: Toggle the '🔥 Attention Heatmap' directly on the editor canvas to inspect your scanpath flow.",
  },
  {
    stepNumber: 3,
    id: "fix-refine",
    badge: "Step 3",
    title: "1-Click AI Fix & Canvas Refinement",
    subtitle: "Non-destructive element mutation with Auto-Layout preservation",
    summary: "Review proposed redesign variations and apply 1-click fixes directly onto the live Gocara Editor canvas. Contrast levels are automatically boosted to WCAG AAA, and mobile touch envelopes are expanded to 48px.",
    keyPoints: [
      "Before & After Toggle: Compare the original baseline screenshot directly against the improved vector tree.",
      "Granular Property Controls: Adjust font size, font weight, padding, margin, corner radius, and colors.",
      "Full Undo / Redo History: Step forward and backward through every micro-adjustment safely.",
    ],
    tips: "Pro-tip: Create named Version Snapshots with score delta badges (+16 pts) to track progression over time.",
  },
  {
    stepNumber: 4,
    id: "figma-sync",
    badge: "Step 4",
    title: "Two-Way Figma Bridge Synchronization",
    subtitle: "Sync approved improvements back to your native Figma canvas via plugin",
    summary: "No manual copying back and forth. Click 'Sync to Figma' in Gocara to generate a secure 6-character Sync Code and a 1-click Figma desktop deep-link (`figma://file/...`). Open the Gocara Bridge Plugin in Figma to review the visual diff and accept mutations with atomic undo support (`Ctrl+Z`).",
    keyPoints: [
      "Truthful Mutation Pipeline: Never performs unauthorized writes; requires explicit designer acceptance.",
      "Auto-Layout Safety: Modifies padding, gap, and dimensions without breaking Auto-Layout frames.",
      "Atomic Commit: Rolls all updates into a single undoable step in your Figma canvas history.",
    ],
    tips: "Pro-tip: The 6-character Sync Code is valid for 30 minutes and can be used on Figma Desktop or Web.",
  },
  {
    stepNumber: 5,
    id: "production-handoff",
    badge: "Step 5",
    title: "Production Code Handoff & Certification",
    subtitle: "Deterministic React TSX, CSS, HTML, and Shareable Audit Certificates",
    summary: "Hand off production-ready assets to your engineering team. Generate clean, accessible React components with Tailwind CSS styling, extract structured design tokens, and export a client-ready UX Audit Certificate.",
    keyPoints: [
      "Semantic React TSX: Clean JSX elements with accessible ARIA tags and escaped strings.",
      "Design Token Package: Standard JSON inventory of color palettes, typography rules, and spacing scale.",
      "Shareable Certificate: Printable executive summary documenting score gains with cryptographic authenticity stamps.",
    ],
    tips: "Pro-tip: Use the browser print action (`Ctrl+P` / `Cmd+P`) to export a clean, client-ready PDF certificate.",
  },
];

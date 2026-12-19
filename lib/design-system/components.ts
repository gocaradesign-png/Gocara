import { normalizeHexUpper } from "../audit/dual-axis-engine.ts";
import type {
  ComponentVariant,
  DesignSystemComponent,
  DesignSystemConfidence,
  PageDesignSnapshot,
  PageTemplateCluster,
  StructuralPatternSummary,
} from "../domain/design-system.ts";
import type { EditableElement } from "../domain/editor.ts";

function inferSemanticKindAndRole(
  el: EditableElement,
  docWidth: number,
  docHeight: number,
  roleHint?: string,
  tagHint?: string,
  buttonIndex = 0,
): { kind: string; semanticRole: string } {
  const tag = tagHint?.toLowerCase();
  const role = roleHint?.toLowerCase();

  if (
    tag === "header" ||
    role === "header" ||
    (el.type === "container" && el.y <= 90 && el.height <= 130 && el.width >= docWidth * 0.55)
  ) {
    return { kind: "Header", semanticRole: "site-header" };
  }
  if (tag === "nav" || role === "nav" || role === "navigation") {
    return { kind: "Navigation", semanticRole: "primary-navigation" };
  }
  if (
    tag === "footer" ||
    role === "footer" ||
    (el.type === "container" && el.y >= docHeight * 0.72 && el.width >= docWidth * 0.55)
  ) {
    return { kind: "Footer", semanticRole: "site-footer" };
  }
  if (el.type === "button") {
    const labelLower = (el.text ?? "").toLowerCase();
    const isDanger = /\b(delete|remove|danger|cancel)\b/.test(labelLower);
    const isSecondary =
      buttonIndex > 0 ||
      /\b(learn|more|compare|secondary|back|view)\b/.test(labelLower);
    const semanticRole = isDanger
      ? "danger-button"
      : isSecondary
        ? "secondary-button"
        : "primary-button";
    return { kind: "Button", semanticRole };
  }
  if (el.type === "input") return { kind: "Input", semanticRole: "form-input" };
  if (el.type === "image") {
    const isLogo = el.y <= 110 && el.height <= 70;
    return { kind: "Image", semanticRole: isLogo ? "brand-logo" : "media-image" };
  }
  if (el.type === "container") {
    if (el.width >= docWidth * 0.6) {
      return el.y <= 320 && el.height >= 200
        ? { kind: "Hero", semanticRole: "hero-section" }
        : { kind: "Section", semanticRole: "page-section" };
    }
    return { kind: "Card", semanticRole: "content-card" };
  }
  if ((el.fontSize ?? 16) >= 24 && el.y <= 360) {
    return { kind: "Hero", semanticRole: "hero-heading" };
  }
  return { kind: "TextBlock", semanticRole: (el.fontSize ?? 16) >= 20 ? "heading" : "body-text" };
}

function buildVariantSignature(el: EditableElement, borderColor?: string): string {
  const bg = normalizeHexUpper(el.backgroundColor) ?? "none";
  const fg = normalizeHexUpper(el.color) ?? "none";
  const br = borderColor ?? "none";
  const r = el.borderRadius !== undefined ? Math.round(el.borderRadius) : "none";
  const p = el.padding !== undefined ? Math.round(el.padding) : "none";
  const fs = el.fontSize !== undefined ? Math.round(el.fontSize) : "none";
  const fw = el.fontWeight !== undefined ? Math.round(el.fontWeight) : "none";
  const hBucket = Math.round(el.height);
  return `${bg}|${fg}|${br}|r:${r}|p:${p}|fs:${fs}|fw:${fw}|h:${hBucket}`;
}

export function extractDesignSystemComponents(
  pages: ReadonlyArray<PageDesignSnapshot>,
): DesignSystemComponent[] {
  // Group by semantic component bucket (e.g. primary-button grouped under Button:primary-button, Card, Header...)
  const groups = new Map<
    string,
    {
      kind: string;
      semanticRole: string;
      variants: Map<string, ComponentVariant>;
      pageIds: Set<string>;
      pageTitles: Set<string>;
      occurrences: number;
    }
  >();

  for (const page of pages) {
    const doc = page.document;
    const roleMap = doc.reconstruction?.elementRoles ?? {};
    const tagMap = doc.reconstruction?.sourceTags ?? {};
    const borderMap = doc.reconstruction?.borderColors ?? {};

    let buttonIdx = 0;
    for (const el of doc.elements) {
      if (el.id === "figma-root-frame") continue;
      const { kind, semanticRole } = inferSemanticKindAndRole(
        el,
        doc.width,
        doc.height,
        roleMap[el.id],
        tagMap[el.id],
        buttonIdx,
      );
      if (el.type === "button") buttonIdx += 1;

      // Keep distinct semantic roles separate so Primary Button and Secondary Button are NOT treated as a defect!
      const groupKey = kind === "Button" ? `${kind}::${semanticRole}` : kind;
      const group = groups.get(groupKey) ?? {
        kind,
        semanticRole,
        variants: new Map<string, ComponentVariant>(),
        pageIds: new Set<string>(),
        pageTitles: new Set<string>(),
        occurrences: 0,
      };

      const borderHex = normalizeHexUpper(borderMap[el.id]);
      const sig = buildVariantSignature(el, borderHex);
      const existingVar = group.variants.get(sig);
      if (existingVar) {
        existingVar.occurrenceCount += 1;
        if (!existingVar.pageIds.includes(page.pageId)) existingVar.pageIds.push(page.pageId);
        if (!existingVar.pageTitles.includes(page.title)) existingVar.pageTitles.push(page.title);
        existingVar.elementRefs.push({
          pageId: page.pageId,
          pageTitle: page.title,
          elementId: el.id,
        });
      } else {
        const bg = normalizeHexUpper(el.backgroundColor);
        const fg = normalizeHexUpper(el.color);
        const variantIdx = group.variants.size + 1;
        group.variants.set(sig, {
          variantId: `${groupKey.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-v${variantIdx}`,
          signature: sig,
          label: el.text?.trim() || `${kind} Variant ${variantIdx}`,
          semanticRole,
          dimensions: { widthPx: Math.round(el.width), heightPx: Math.round(el.height) },
          colors: {
            ...(fg ? { color: fg } : {}),
            ...(bg ? { backgroundColor: bg } : {}),
            ...(borderHex ? { borderColor: borderHex } : {}),
          },
          ...(el.fontSize !== undefined
            ? {
                typography: {
                  fontSizePx: Math.round(el.fontSize),
                  fontWeight: Math.round(el.fontWeight ?? 400),
                },
              }
            : {}),
          ...(el.padding !== undefined ? { paddingPx: Math.round(el.padding) } : {}),
          ...(el.borderRadius !== undefined ? { borderRadiusPx: Math.round(el.borderRadius) } : {}),
          states: kind === "Button" || kind === "Input" ? ["default", "hover", "focus", "disabled"] : ["default"],
          occurrenceCount: 1,
          pageIds: [page.pageId],
          pageTitles: [page.title],
          elementRefs: [{ pageId: page.pageId, pageTitle: page.title, elementId: el.id }],
        });
      }

      group.occurrences += 1;
      group.pageIds.add(page.pageId);
      group.pageTitles.add(page.title);
      groups.set(groupKey, group);
    }
  }

  const components: DesignSystemComponent[] = [];
  for (const [key, group] of groups.entries()) {
    const variants = [...group.variants.values()].sort(
      (a, b) => b.occurrenceCount - a.occurrenceCount,
    );
    const canonical = variants[0]!;
    const multiPageVariants = variants.filter((v) => v.pageIds.length > 0);
    const differences: string[] = [];

    if (multiPageVariants.length > 1) {
      const bgs = new Set(multiPageVariants.map((v) => v.colors.backgroundColor ?? "none"));
      const fgs = new Set(multiPageVariants.map((v) => v.colors.color ?? "none"));
      const radii = new Set(multiPageVariants.map((v) => v.borderRadiusPx ?? "none"));
      const paddings = new Set(multiPageVariants.map((v) => v.paddingPx ?? "none"));
      const heights = new Set(multiPageVariants.map((v) => v.dimensions.heightPx));
      const fonts = new Set(
        multiPageVariants.map((v) =>
          v.typography ? `${v.typography.fontSizePx}px/${v.typography.fontWeight}` : "none",
        ),
      );

      if (bgs.size > 1) differences.push(`Background colors differ: ${[...bgs].filter((x) => x !== "none").join(" vs ")}`);
      if (fgs.size > 1) differences.push(`Text colors differ: ${[...fgs].filter((x) => x !== "none").join(" vs ")}`);
      if (radii.size > 1) differences.push(`Border radius differs: ${[...radii].filter((x) => x !== "none").map((r) => `${r}px`).join(" vs ")}`);
      if (paddings.size > 1) differences.push(`Padding differs: ${[...paddings].filter((x) => x !== "none").map((p) => `${p}px`).join(" vs ")}`);
      if (heights.size > 1 && (group.kind === "Button" || group.kind === "Header" || group.kind === "Input")) {
        differences.push(`Heights differ: ${[...heights].map((h) => `${h}px`).join(" vs ")}`);
      }
      if (fonts.size > 1 && group.kind !== "TextBlock") {
        differences.push(`Typography differs: ${[...fonts].filter((x) => x !== "none").join(" vs ")}`);
      }
    }

    const isContentFreeVariation = group.kind === "TextBlock" || group.kind === "Image" || group.kind === "Section";
    const hasMeaningfulDrift = !isContentFreeVariation && differences.length > 0 && group.pageIds.size >= 2;
    const driftClassification: DesignSystemComponent["driftClassification"] = !hasMeaningfulDrift
      ? multiPageVariants.length > 1 && isContentFreeVariation
        ? "intentional-variants"
        : "consistent"
      : "accidental-inconsistency";

    const confidence: DesignSystemConfidence =
      group.pageIds.size >= 2 && group.occurrences >= 2
        ? "high"
        : group.occurrences >= 2
          ? "medium"
          : "low";

    const friendlyName =
      group.kind === "Button"
        ? group.semanticRole === "primary-button"
          ? "Primary Button"
          : group.semanticRole === "secondary-button"
            ? "Secondary Button"
            : "Danger Button"
        : group.kind;

    components.push({
      id: `comp-${key.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: group.kind,
      name: friendlyName,
      semanticRole: group.semanticRole,
      occurrences: group.occurrences,
      pageIds: [...group.pageIds],
      pageTitles: [...group.pageTitles],
      variants,
      canonicalVariantId: canonical.variantId,
      hasDrift: hasMeaningfulDrift,
      driftClassification,
      confidence,
      differences,
    });
  }

  return components.sort((a, b) => b.occurrences - a.occurrences || a.name.localeCompare(b.name));
}

export function analyzeStructuralPatterns(pages: ReadonlyArray<PageDesignSnapshot>): {
  navigation: StructuralPatternSummary;
  header: StructuralPatternSummary;
  footer: StructuralPatternSummary;
  templates: PageTemplateCluster[];
} {
  const navPerPage: StructuralPatternSummary["perPage"] = [];
  const headerPerPage: StructuralPatternSummary["perPage"] = [];
  const footerPerPage: StructuralPatternSummary["perPage"] = [];
  const templateBuckets = new Map<string, { sections: string[]; pageIds: string[]; pageTitles: string[] }>();

  for (const page of pages) {
    const doc = page.document;
    const roleMap = doc.reconstruction?.elementRoles ?? {};
    const tagMap = doc.reconstruction?.sourceTags ?? {};

    // Top band navigation items
    const topNavItems = doc.elements
      .filter((e) => {
        const tag = tagMap[e.id]?.toLowerCase();
        const role = roleMap[e.id]?.toLowerCase();
        return (
          tag === "nav" ||
          role === "nav" ||
          role === "navigation" ||
          (e.type === "text" && e.y <= 90 && (e.fontSize ?? 16) <= 18)
        );
      })
      .sort((a, b) => a.x - b.x)
      .map((e) => e.text?.trim())
      .filter((t): t is string => Boolean(t));

    const headerEl = doc.elements.find(
      (e) =>
        tagMap[e.id]?.toLowerCase() === "header" ||
        roleMap[e.id]?.toLowerCase() === "header" ||
        (e.type === "container" && e.y <= 90 && e.height <= 130 && e.width >= doc.width * 0.55),
    );
    const footerEl = doc.elements.find(
      (e) =>
        tagMap[e.id]?.toLowerCase() === "footer" ||
        roleMap[e.id]?.toLowerCase() === "footer" ||
        (e.type === "container" && e.y >= doc.height * 0.72 && e.width >= doc.width * 0.55),
    );

    const navSig = topNavItems.join(" -> ") || (headerEl ? "header-without-text-nav" : "no-nav-detected");
    navPerPage.push({
      pageId: page.pageId,
      pageTitle: page.title,
      signature: navSig,
      items: topNavItems,
      details: topNavItems.length > 0 ? topNavItems.join(" → ") : "No explicit nav links extracted",
    });

    const headerHeight = headerEl ? Math.round(headerEl.height) : undefined;
    const headerBg = normalizeHexUpper(headerEl?.backgroundColor) ?? "none";
    const headerSig = headerEl ? `h:${headerHeight}|bg:${headerBg}` : "no-header-detected";
    headerPerPage.push({
      pageId: page.pageId,
      pageTitle: page.title,
      signature: headerSig,
      ...(headerHeight !== undefined ? { heightPx: headerHeight } : {}),
      details: headerEl ? `${headerHeight}px · bg ${headerBg}` : "No distinct header block detected",
    });

    const footerHeight = footerEl ? Math.round(footerEl.height) : undefined;
    const footerBg = normalizeHexUpper(footerEl?.backgroundColor) ?? "none";
    const footerSig = footerEl ? `h:${footerHeight}|bg:${footerBg}` : "no-footer-detected";
    footerPerPage.push({
      pageId: page.pageId,
      pageTitle: page.title,
      signature: footerSig,
      ...(footerHeight !== undefined ? { heightPx: footerHeight } : {}),
      details: footerEl ? `${footerHeight}px · bg ${footerBg}` : "No distinct footer block detected",
    });

    // Page template fingerprint from high-level structural landmarks
    const sections: string[] = [];
    if (headerEl || topNavItems.length > 0) sections.push("Header");
    if (doc.elements.some((e) => (e.fontSize ?? 0) >= 24 && e.y <= 360)) sections.push("Hero");
    if (doc.elements.some((e) => e.type === "container" && e.width < doc.width * 0.6)) sections.push("Cards");
    if (doc.elements.some((e) => e.type === "input")) sections.push("Form");
    if (doc.elements.some((e) => e.type === "button")) sections.push("CTA");
    if (footerEl) sections.push("Footer");
    const tmplKey = sections.join("+") || "Custom Canvas";
    const bucket = templateBuckets.get(tmplKey) ?? { sections, pageIds: [], pageTitles: [] };
    bucket.pageIds.push(page.pageId);
    bucket.pageTitles.push(page.title);
    templateBuckets.set(tmplKey, bucket);
  }

  const buildSummary = (
    kind: "navigation" | "header" | "footer",
    perPage: StructuralPatternSummary["perPage"],
    missingToken: string,
  ): StructuralPatternSummary => {
    const observed = perPage.filter((p) => p.signature !== missingToken);
    if (observed.length < 2) {
      return {
        kind,
        status: "insufficient-evidence",
        confidence: "low",
        summary: `Limited ${kind} evidence across pages (${observed.length}/${perPage.length} pages contain explicit ${kind} landmarks).`,
        differences: [],
        perPage,
      };
    }

    const sigs = new Set(observed.map((p) => p.signature));
    const missingPages = perPage.filter((p) => p.signature === missingToken);
    const differences: string[] = [];
    if (sigs.size > 1) {
      for (const p of observed) {
        differences.push(`${p.pageTitle}: ${p.details}`);
      }
    }
    if (missingPages.length > 0) {
      differences.push(`Not detected on: ${missingPages.map((m) => m.pageTitle).join(", ")}`);
    }

    const status = differences.length > 0 ? "drift-detected" : "consistent";
    return {
      kind,
      status,
      confidence: observed.length >= 2 ? "high" : "medium",
      summary:
        status === "consistent"
          ? `${kind[0]!.toUpperCase() + kind.slice(1)} structure matches across ${observed.length} pages.`
          : `${kind[0]!.toUpperCase() + kind.slice(1)} differences detected across pages.`,
      differences,
      perPage,
    };
  };

  const templates: PageTemplateCluster[] = [...templateBuckets.entries()].map(
    ([key, val], idx) => ({
      id: `template-${idx + 1}`,
      templateName: val.sections.includes("Hero")
        ? `Marketing / Landing Template (${val.pageIds.length} page${val.pageIds.length === 1 ? "" : "s"})`
        : val.sections.includes("Form")
          ? `Interactive / Form Template (${val.pageIds.length} page${val.pageIds.length === 1 ? "" : "s"})`
          : `Layout Template ${idx + 1} (${key})`,
      sections: val.sections,
      pageIds: val.pageIds,
      pageTitles: val.pageTitles,
    }),
  );

  return {
    navigation: buildSummary("navigation", navPerPage, "no-nav-detected"),
    header: buildSummary("header", headerPerPage, "no-header-detected"),
    footer: buildSummary("footer", footerPerPage, "no-footer-detected"),
    templates,
  };
}

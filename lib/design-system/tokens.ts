import { normalizeHexUpper } from "../audit/dual-axis-engine.ts";
import type {
  ColorTokenClassification,
  ColorTokenRole,
  DesignSystemColorToken,
  DesignSystemConfidence,
  DesignSystemRadiusToken,
  DesignSystemShadowToken,
  DesignSystemSpacingToken,
  DesignSystemTokensSummary,
  DesignSystemTypographyToken,
  PageDesignSnapshot,
  SpacingTokenContext,
} from "../domain/design-system.ts";
import type { EditableElement } from "../domain/editor.ts";

function parseRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace("#", "");
  if (!/^[0-9A-F]{6}$/i.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function computeColorDistance(hexA: string, hexB: string): number {
  const rgbA = parseRgb(hexA);
  const rgbB = parseRgb(hexB);
  if (!rgbA || !rgbB) return 999;
  const dr = rgbA[0] - rgbB[0];
  const dg = rgbA[1] - rgbB[1];
  const db = rgbA[2] - rgbB[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function resolveSemanticComponentKind(
  el: EditableElement,
  docHeight: number,
  roleTag?: string,
  sourceTag?: string,
): string {
  const tag = sourceTag?.toLowerCase();
  const role = roleTag?.toLowerCase();
  if (tag === "header" || role === "header" || (el.type === "container" && el.y <= 90 && el.height <= 120)) {
    return "Header";
  }
  if (tag === "nav" || role === "navigation" || role === "nav") return "Navigation";
  if (tag === "footer" || role === "footer" || (el.type === "container" && el.y >= docHeight * 0.72)) {
    return "Footer";
  }
  if (el.type === "button") return "Button";
  if (el.type === "input") return "Input";
  if (el.type === "image") return "Image";
  if (el.type === "container") return el.width >= 600 ? "Section" : "Card";
  return "TextBlock";
}

function resolveColorRole(el: EditableElement, kind: string, channel: "fg" | "bg" | "border", buttonRank: number): ColorTokenRole {
  if (channel === "border") return "border";
  if (channel === "fg") {
    if (kind === "Button") return "detected";
    const size = el.fontSize ?? 16;
    return size >= 18 ? "text" : "muted-text";
  }
  if (kind === "Header" || kind === "Footer" || kind === "Card" || kind === "Section") return "surface";
  if (kind === "Button") {
    return buttonRank === 0 ? "primary" : buttonRank === 1 ? "secondary" : "accent";
  }
  return "detected";
}

function deriveConfidence(pageCount: number, usageCount: number): DesignSystemConfidence {
  if (pageCount >= 2 && usageCount >= 2) return "high";
  if (usageCount >= 2) return "medium";
  return "low";
}

function inferTypographyRole(el: EditableElement): DesignSystemTypographyToken["role"] {
  if (el.type === "button") return "Button";
  const size = el.fontSize ?? 16;
  if (size >= 30) return "H1";
  if (size >= 22) return "H2";
  if (size >= 18) return "H3";
  if (size >= 14) return "Body";
  return "Caption";
}

export function extractDesignSystemTokens(
  pages: ReadonlyArray<PageDesignSnapshot>,
): DesignSystemTokensSummary {
  const colorAccumulator = new Map<
    string,
    {
      hex: string;
      roles: Map<ColorTokenRole, number>;
      usageCount: number;
      pageIds: Set<string>;
      pageTitles: Set<string>;
      componentKinds: Set<string>;
      semanticRoles: Set<string>;
    }
  >();

  const recordColor = (
    rawHex: string | undefined,
    role: ColorTokenRole,
    page: PageDesignSnapshot,
    componentKind: string,
    semanticRole: string,
  ) => {
    const hex = normalizeHexUpper(rawHex);
    if (!hex) return;
    const entry = colorAccumulator.get(hex) ?? {
      hex,
      roles: new Map<ColorTokenRole, number>(),
      usageCount: 0,
      pageIds: new Set<string>(),
      pageTitles: new Set<string>(),
      componentKinds: new Set<string>(),
      semanticRoles: new Set<string>(),
    };
    entry.roles.set(role, (entry.roles.get(role) ?? 0) + 1);
    entry.usageCount += 1;
    entry.pageIds.add(page.pageId);
    entry.pageTitles.add(page.title);
    entry.componentKinds.add(componentKind);
    entry.semanticRoles.add(semanticRole);
    colorAccumulator.set(hex, entry);
  };

  const typographyMap = new Map<
    string,
    {
      role: DesignSystemTypographyToken["role"];
      fontFamily: string;
      fontSizePx: number;
      fontWeight: number;
      lineHeight: number;
      usageCount: number;
      pageIds: Set<string>;
      pageTitles: Set<string>;
    }
  >();

  const spacingMap = new Map<
    number,
    {
      valuePx: number;
      contexts: Set<SpacingTokenContext>;
      usageCount: number;
      pageIds: Set<string>;
      pageTitles: Set<string>;
      roleUsage: Map<string, Set<string>>;
    }
  >();

  const radiusMap = new Map<
    number,
    {
      valuePx: number;
      componentRoles: Set<string>;
      usageCount: number;
      pageIds: Set<string>;
      pageTitles: Set<string>;
    }
  >();

  const roleRadiusTracker = new Map<string, Set<number>>();
  const roleColorTracker = new Map<string, Set<string>>();
  const roleSpacingTracker = new Map<string, Map<number, Set<string>>>();

  const shadowMap = new Map<
    string,
    {
      value: string;
      componentRoles: Set<string>;
      usageCount: number;
      pageIds: Set<string>;
      pageTitles: Set<string>;
    }
  >();

  for (const page of pages) {
    const doc = page.document;
    const roleMap = doc.reconstruction?.elementRoles ?? {};
    const tagMap = doc.reconstruction?.sourceTags ?? {};
    const borderMap = doc.reconstruction?.borderColors ?? {};

    recordColor(doc.backgroundColor, "background", page, "Page", "canvas-background");

    let buttonRank = 0;
    const detectedDomFont =
      doc.source === "website-dom"
        ? doc.reconstruction?.capturedWebsiteSnapshot?.cssText.match(
            /font-family:\s*([^;}{]+)/i,
          )?.[1]?.trim()
        : undefined;
    const pageFontFamily = detectedDomFont || (doc.source === "figma" ? "Figma Font / Inter" : "Document Default");

    for (const el of doc.elements) {
      const kind = resolveSemanticComponentKind(el, doc.height, roleMap[el.id], tagMap[el.id]);
      const semanticRole =
        kind === "Button"
          ? buttonRank === 0
            ? "primary-cta"
            : "secondary-cta"
          : kind.toLowerCase();

      if (el.backgroundColor) {
        const cRole = resolveColorRole(el, kind, "bg", buttonRank);
        recordColor(el.backgroundColor, cRole, page, kind, `${semanticRole}:bg`);
        const normBg = normalizeHexUpper(el.backgroundColor);
        if (normBg && (kind === "Button" || kind === "Header" || kind === "Card")) {
          const tracker = roleColorTracker.get(`${semanticRole}:bg`) ?? new Set<string>();
          tracker.add(normBg);
          roleColorTracker.set(`${semanticRole}:bg`, tracker);
        }
      }

      if (el.color && (el.type === "text" || el.type === "button" || el.type === "input")) {
        const cRole = resolveColorRole(el, kind, "fg", buttonRank);
        recordColor(el.color, cRole, page, kind, `${semanticRole}:fg`);
        if (el.type === "text") {
          const tRole = inferTypographyRole(el);
          const normFg = normalizeHexUpper(el.color);
          if (normFg) {
            const tracker = roleColorTracker.get(`${tRole}:fg`) ?? new Set<string>();
            tracker.add(normFg);
            roleColorTracker.set(`${tRole}:fg`, tracker);
          }
        }
      }

      if (borderMap[el.id]) {
        recordColor(borderMap[el.id], "border", page, kind, `${semanticRole}:border`);
      }

      if (el.type === "button") {
        buttonRank += 1;
      }

      if (el.type === "text" || el.type === "button") {
        const tRole = inferTypographyRole(el);
        const fontSizePx = Math.round(el.fontSize ?? (tRole === "Button" ? 15 : 16));
        const fontWeight = Math.round(el.fontWeight ?? (fontSizePx >= 22 ? 700 : tRole === "Button" ? 600 : 400));
        const lineHeight = fontSizePx >= 28 ? 1.2 : fontSizePx >= 20 ? 1.3 : 1.5;
        const tKey = `${tRole}|${pageFontFamily}|${fontSizePx}|${fontWeight}`;
        const tEntry = typographyMap.get(tKey) ?? {
          role: tRole,
          fontFamily: pageFontFamily,
          fontSizePx,
          fontWeight,
          lineHeight,
          usageCount: 0,
          pageIds: new Set<string>(),
          pageTitles: new Set<string>(),
        };
        tEntry.usageCount += 1;
        tEntry.pageIds.add(page.pageId);
        tEntry.pageTitles.add(page.title);
        typographyMap.set(tKey, tEntry);
      }

      if (typeof el.padding === "number" && el.padding > 0) {
        const val = Math.round(el.padding);
        const context: SpacingTokenContext =
          kind === "Section"
            ? "section-padding"
            : kind === "Button"
              ? "button-padding"
              : "card-padding";
        const sEntry = spacingMap.get(val) ?? {
          valuePx: val,
          contexts: new Set<SpacingTokenContext>(),
          usageCount: 0,
          pageIds: new Set<string>(),
          pageTitles: new Set<string>(),
          roleUsage: new Map<string, Set<string>>(),
        };
        sEntry.contexts.add(context);
        sEntry.usageCount += 1;
        sEntry.pageIds.add(page.pageId);
        sEntry.pageTitles.add(page.title);
        spacingMap.set(val, sEntry);

        const roleStats = roleSpacingTracker.get(context) ?? new Map<number, Set<string>>();
        const pagesForVal = roleStats.get(val) ?? new Set<string>();
        pagesForVal.add(page.pageId);
        roleStats.set(val, pagesForVal);
        roleSpacingTracker.set(context, roleStats);
      }

      if (typeof el.margin === "number" && el.margin > 0) {
        const val = Math.round(el.margin);
        const sEntry = spacingMap.get(val) ?? {
          valuePx: val,
          contexts: new Set<SpacingTokenContext>(),
          usageCount: 0,
          pageIds: new Set<string>(),
          pageTitles: new Set<string>(),
          roleUsage: new Map<string, Set<string>>(),
        };
        sEntry.contexts.add("margin");
        sEntry.usageCount += 1;
        sEntry.pageIds.add(page.pageId);
        sEntry.pageTitles.add(page.title);
        spacingMap.set(val, sEntry);
      }

      if (typeof el.borderRadius === "number" && el.borderRadius >= 0) {
        const rVal = Math.round(el.borderRadius);
        const rEntry = radiusMap.get(rVal) ?? {
          valuePx: rVal,
          componentRoles: new Set<string>(),
          usageCount: 0,
          pageIds: new Set<string>(),
          pageTitles: new Set<string>(),
        };
        rEntry.componentRoles.add(semanticRole);
        rEntry.usageCount += 1;
        rEntry.pageIds.add(page.pageId);
        rEntry.pageTitles.add(page.title);
        radiusMap.set(rVal, rEntry);

        const rSet = roleRadiusTracker.get(semanticRole) ?? new Set<number>();
        rSet.add(rVal);
        roleRadiusTracker.set(semanticRole, rSet);
      }
    }

    const cssText = doc.reconstruction?.capturedWebsiteSnapshot?.cssText;
    if (cssText) {
      const shadowMatches = cssText.matchAll(/box-shadow:\s*([^;}{]+);/gi);
      for (const match of shadowMatches) {
        const raw = match[1]?.trim();
        if (!raw || raw.toLowerCase() === "none") continue;
        const normalizedShadow = raw.replace(/\s+/g, " ");
        const sEntry = shadowMap.get(normalizedShadow) ?? {
          value: normalizedShadow,
          componentRoles: new Set<string>(["card"]),
          usageCount: 0,
          pageIds: new Set<string>(),
          pageTitles: new Set<string>(),
        };
        sEntry.usageCount += 1;
        sEntry.pageIds.add(page.pageId);
        sEntry.pageTitles.add(page.title);
        shadowMap.set(normalizedShadow, sEntry);
      }
    }
  }

  // Finalize colors with near-duplicate and conflicting role detection
  const rawColorEntries = [...colorAccumulator.values()].sort(
    (a, b) => b.usageCount - a.usageCount || a.hex.localeCompare(b.hex),
  );
  const colors: DesignSystemColorToken[] = rawColorEntries.map((entry, idx) => {
    let dominantRole: ColorTokenRole = "detected";
    let maxRoleCount = -1;
    for (const [role, count] of entry.roles.entries()) {
      if (count > maxRoleCount) {
        maxRoleCount = count;
        dominantRole = role;
      }
    }

    const nearDuplicates: string[] = [];
    for (const other of rawColorEntries) {
      if (other.hex === entry.hex) continue;
      if (computeColorDistance(entry.hex, other.hex) <= 28) {
        nearDuplicates.push(other.hex);
      }
    }

    let hasRoleConflict = false;
    for (const semRole of entry.semanticRoles) {
      const distinctForRole = roleColorTracker.get(semRole);
      if (distinctForRole && distinctForRole.size > 1) {
        hasRoleConflict = true;
        break;
      }
    }

    const classification: ColorTokenClassification = hasRoleConflict
      ? "conflicting"
      : nearDuplicates.length > 0
        ? "near-duplicate"
        : "consistent";

    return {
      id: `color-token-${idx + 1}`,
      hex: entry.hex,
      role: dominantRole,
      usageCount: entry.usageCount,
      pageIds: [...entry.pageIds],
      pageTitles: [...entry.pageTitles],
      componentKinds: [...entry.componentKinds],
      classification,
      ...(nearDuplicates.length > 0 ? { nearDuplicates } : {}),
      confidence: deriveConfidence(entry.pageIds.size, entry.usageCount),
    };
  });

  // Finalize typography tokens & detect per-role drift
  const typoByRoleCount = new Map<DesignSystemTypographyToken["role"], Set<string>>();
  for (const t of typographyMap.values()) {
    const sigs = typoByRoleCount.get(t.role) ?? new Set<string>();
    sigs.add(`${t.fontSizePx}:${t.fontWeight}:${t.fontFamily}`);
    typoByRoleCount.set(t.role, sigs);
  }
  const typography: DesignSystemTypographyToken[] = [...typographyMap.values()]
    .sort((a, b) => b.fontSizePx - a.fontSizePx || b.usageCount - a.usageCount)
    .map((t, idx) => ({
      id: `typo-token-${idx + 1}`,
      role: t.role,
      fontFamily: t.fontFamily,
      fontSizePx: t.fontSizePx,
      fontWeight: t.fontWeight,
      lineHeight: t.lineHeight,
      usageCount: t.usageCount,
      pageIds: [...t.pageIds],
      pageTitles: [...t.pageTitles],
      driftDetected: (typoByRoleCount.get(t.role)?.size ?? 0) > 1,
      confidence: deriveConfidence(t.pageIds.size, t.usageCount),
    }));

  // Finalize spacing & detect outliers
  const outlierValues = new Set<number>();
  for (const roleStats of roleSpacingTracker.values()) {
    if (roleStats.size <= 1) continue;
    const sortedVals = [...roleStats.entries()].sort((a, b) => b[1].size - a[1].size);
    const dominantPageCount = sortedVals[0]?.[1].size ?? 0;
    for (const [val, valPages] of sortedVals.slice(1)) {
      if (valPages.size <= dominantPageCount) {
        outlierValues.add(val);
      }
    }
  }
  const spacing: DesignSystemSpacingToken[] = [...spacingMap.values()]
    .sort((a, b) => a.valuePx - b.valuePx)
    .map((s, idx) => ({
      id: `space-token-${idx + 1}`,
      valuePx: s.valuePx,
      contexts: [...s.contexts],
      usageCount: s.usageCount,
      pageIds: [...s.pageIds],
      pageTitles: [...s.pageTitles],
      isOutlier: outlierValues.has(s.valuePx),
      confidence: deriveConfidence(s.pageIds.size, s.usageCount),
    }));

  // Finalize radii
  const radii: DesignSystemRadiusToken[] = [...radiusMap.values()]
    .sort((a, b) => a.valuePx - b.valuePx)
    .map((r, idx) => {
      const inconsistentRoles = [...r.componentRoles].filter(
        (role) => (roleRadiusTracker.get(role)?.size ?? 0) > 1,
      );
      return {
        id: `radius-token-${idx + 1}`,
        valuePx: r.valuePx,
        componentRoles: [...r.componentRoles],
        usageCount: r.usageCount,
        pageIds: [...r.pageIds],
        pageTitles: [...r.pageTitles],
        inconsistentRoles,
        confidence: deriveConfidence(r.pageIds.size, r.usageCount),
      };
    });

  // Finalize shadows
  const shadows: DesignSystemShadowToken[] = [...shadowMap.values()]
    .sort((a, b) => b.usageCount - a.usageCount)
    .map((sh, idx) => ({
      id: `shadow-token-${idx + 1}`,
      value: sh.value,
      elevationLabel: sh.value.includes("20px") || sh.value.includes("24px") ? "Elevation High" : "Elevation Subtle",
      componentRoles: [...sh.componentRoles],
      usageCount: sh.usageCount,
      pageIds: [...sh.pageIds],
      pageTitles: [...sh.pageTitles],
      evidenceAvailable: true,
      confidence: deriveConfidence(sh.pageIds.size, sh.usageCount),
    }));

  return {
    colors,
    typography,
    spacing,
    radii,
    shadows,
    totalTokenCount:
      colors.length + typography.length + spacing.length + radii.length + shadows.length,
  };
}

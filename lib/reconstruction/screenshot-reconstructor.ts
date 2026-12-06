import type { EditableElement, EditorDocument } from "../domain/editor.ts";

export interface OcrTextBlock {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
}

export interface ScreenshotReconstructionResult {
  supported: boolean;
  source: "screenshot-reconstruction";
  confidence: number;
  document?: EditorDocument;
  reason?: string;
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function rgbDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

interface RegionBox {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
  cellCount: number;
  sumR: number;
  sumG: number;
  sumB: number;
  sumEdge: number;
}

/**
 * Deterministically analyzes an RGBA pixel buffer (from canvas or PNG/JPG decoder)
 * to extract dominant surfaces, navigation bars, colored card containers, CTA buttons,
 * and typography rows into an editable EditorDocument (`source: "screenshot-reconstruction"`).
 *
 * Returns `supported: false` when the image is blank/flat, too small, or lacks
 * reliable structural UI regions — preventing fabricated results.
 */
export function reconstructFromRgbaPixels(
  pixels: Uint8ClampedArray,
  gridWidth: number,
  gridHeight: number,
  originalWidth: number,
  originalHeight: number,
  options?: {
    projectId?: string;
    designInputId?: string;
    sourceLabel?: string;
    ocrBlocks?: OcrTextBlock[];
  },
): ScreenshotReconstructionResult {
  if (
    originalWidth < 120 ||
    originalHeight < 120 ||
    gridWidth < 24 ||
    gridHeight < 24 ||
    pixels.length < gridWidth * gridHeight * 4
  ) {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  // 1. Determine dominant canvas background color via perimeter + sparse histogram
  const bucketCounts = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (let y = 0; y < gridHeight; y += 2) {
    for (let x = 0; x < gridWidth; x += 2) {
      const idx = (y * gridWidth + x) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const key = `${r >> 4}-${g >> 4}-${b >> 4}`;
      const prev = bucketCounts.get(key);
      if (prev) {
        prev.count += 1;
        prev.r += r;
        prev.g += g;
        prev.b += b;
      } else {
        bucketCounts.set(key, { count: 1, r, g, b });
      }
    }
  }

  let bgEntry = { count: 1, r: 255, g: 255, b: 255 };
  for (const entry of bucketCounts.values()) {
    if (entry.count > bgEntry.count) bgEntry = entry;
  }
  const bgR = Math.round(bgEntry.r / bgEntry.count);
  const bgG = Math.round(bgEntry.g / bgEntry.count);
  const bgB = Math.round(bgEntry.b / bgEntry.count);
  const backgroundColor = rgbToHex(bgR, bgG, bgB);
  const bgLum = luminance(bgR, bgG, bgB);

  // 2. Partition pixels into coarse layout cells (cellSize = 4px on normalized grid)
  const cellSize = 4;
  const cols = Math.floor(gridWidth / cellSize);
  const rows = Math.floor(gridHeight / cellSize);
  if (cols < 6 || rows < 6) {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  const totalCells = cols * rows;
  const activeMask = new Uint8Array(totalCells);
  const cellR = new Uint8Array(totalCells);
  const cellG = new Uint8Array(totalCells);
  const cellB = new Uint8Array(totalCells);
  const cellEdge = new Float32Array(totalCells);

  let activeCount = 0;
  let highEdgeCells = 0;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let sR = 0;
      let sG = 0;
      let sB = 0;
      let sDiff = 0;
      let edges = 0;
      let samples = 0;

      for (let dy = 0; dy < cellSize; dy += 1) {
        for (let dx = 0; dx < cellSize; dx += 1) {
          const px = c * cellSize + dx;
          const py = r * cellSize + dy;
          const pIdx = (py * gridWidth + px) * 4;
          const pr = pixels[pIdx];
          const pg = pixels[pIdx + 1];
          const pb = pixels[pIdx + 2];
          sR += pr;
          sG += pg;
          sB += pb;
          sDiff += rgbDistance(pr, pg, pb, bgR, bgG, bgB);
          samples += 1;

          if (dx + 1 < cellSize) {
            const nextIdx = pIdx + 4;
            const lumDelta = Math.abs(
              luminance(pr, pg, pb) - luminance(pixels[nextIdx], pixels[nextIdx + 1], pixels[nextIdx + 2]),
            );
            if (lumDelta > 0.14) edges += 1;
          }
        }
      }

      const avgR = Math.round(sR / samples);
      const avgG = Math.round(sG / samples);
      const avgB = Math.round(sB / samples);
      const avgDiff = sDiff / samples;
      const cellIdx = r * cols + c;

      cellR[cellIdx] = avgR;
      cellG[cellIdx] = avgG;
      cellB[cellIdx] = avgB;
      cellEdge[cellIdx] = edges / samples;

      if (avgDiff > 22 || edges >= 2) {
        activeMask[cellIdx] = 1;
        activeCount += 1;
      }
      if (edges >= 3) {
        highEdgeCells += 1;
      }
    }
  }

  const activeRatio = activeCount / totalCells;
  const edgeRatio = highEdgeCells / totalCells;

  // Guard against empty/uniform images OR chaotic pure pixel noise without coherent UI regions
  if (activeRatio < 0.015) {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0.08,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  // 3. Connected-component extraction (4-connected with 1-cell horizontal word-kerning bridge)
  const visited = new Uint8Array(totalCells);
  const rawRegions: RegionBox[] = [];

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const startIdx = r * cols + c;
      if (!activeMask[startIdx] || visited[startIdx]) continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      const box: RegionBox = {
        minCol: c,
        maxCol: c,
        minRow: r,
        maxRow: r,
        cellCount: 0,
        sumR: 0,
        sumG: 0,
        sumB: 0,
        sumEdge: 0,
      };

      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;

        box.minCol = Math.min(box.minCol, cc);
        box.maxCol = Math.max(box.maxCol, cc);
        box.minRow = Math.min(box.minRow, cr);
        box.maxRow = Math.max(box.maxRow, cr);
        box.cellCount += 1;
        box.sumR += cellR[cur];
        box.sumG += cellG[cur];
        box.sumB += cellB[cur];
        box.sumEdge += cellEdge[cur];

        // Neighbor offsets (including 1-cell horizontal gap bridging inside same text line / button)
        const neighbors: Array<[number, number]> = [
          [cr - 1, cc],
          [cr + 1, cc],
          [cr, cc - 1],
          [cr, cc + 1],
          [cr, cc + 2],
        ];

        for (const [nr, nc] of neighbors) {
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
          const nIdx = nr * cols + nc;
          if (!activeMask[nIdx] || visited[nIdx]) continue;

          // Keep distinct contrasting fills (e.g. dark button inside green card) separated cleanly
          const colorShift = rgbDistance(cellR[cur], cellG[cur], cellB[cur], cellR[nIdx], cellG[nIdx], cellB[nIdx]);
          if (colorShift > 95 && box.cellCount > 6 && cellEdge[nIdx] < 0.2) continue;

          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      const spanCols = box.maxCol - box.minCol + 1;
      const spanRows = box.maxRow - box.minRow + 1;
      if (spanCols >= 2 && spanRows >= 1 && box.cellCount >= 2) {
        rawRegions.push(box);
      }
    }
  }

  // Merge adjacent/small fragments or sort top-to-bottom left-to-right
  const scaleX = originalWidth / gridWidth;
  const scaleY = originalHeight / gridHeight;

  const elements: EditableElement[] = [];
  const elementRoles: Record<string, string> = {};
  const borderColors: Record<string, string> = {};

  let headingCounter = 0;
  let bodyCounter = 0;
  let ctaCounter = 0;
  let cardCounter = 0;
  let navAdded = false;

  const defaultInk = bgLum >= 0.55 ? "#111622" : "#f8fafc";
  const mutedInk = bgLum >= 0.55 ? "#475569" : "#94a3b8";

  // Sort top-to-bottom, left-to-right
  rawRegions.sort((a, b) => (a.minRow !== b.minRow ? a.minRow - b.minRow : a.minCol - b.minCol));

  for (const reg of rawRegions) {
    if (elements.length >= 16) break;

    const x = Math.round(reg.minCol * cellSize * scaleX);
    const y = Math.round(reg.minRow * cellSize * scaleY);
    const w = Math.max(24, Math.round((reg.maxCol - reg.minCol + 1) * cellSize * scaleX));
    const h = Math.max(18, Math.round((reg.maxRow - reg.minRow + 1) * cellSize * scaleY));

    const avgR = Math.round(reg.sumR / reg.cellCount);
    const avgG = Math.round(reg.sumG / reg.cellCount);
    const avgB = Math.round(reg.sumB / reg.cellCount);
    const avgHex = rgbToHex(avgR, avgG, avgB);
    const regLum = luminance(avgR, avgG, avgB);
    const avgEdge = reg.sumEdge / reg.cellCount;
    const fillDensity = reg.cellCount / ((reg.maxCol - reg.minCol + 1) * (reg.maxRow - reg.minRow + 1));

    const wRatio = w / originalWidth;
    const hRatio = h / originalHeight;
    const topRatio = y / originalHeight;
    const isSolidFill = fillDensity >= 0.55 && rgbDistance(avgR, avgG, avgB, bgR, bgG, bgB) > 28;

    // Classify Top Navigation Region
    if (!navAdded && topRatio < 0.14 && wRatio >= 0.45 && h <= Math.max(110, originalHeight * 0.14)) {
      navAdded = true;
      const navId = "recon-nav-bar";
      elements.push({
        id: navId,
        type: "container",
        text: "Navigation Header Bar (Reconstructed)",
        x,
        y,
        width: w,
        height: h,
        backgroundColor: isSolidFill ? avgHex : backgroundColor,
        color: isSolidFill && regLum < 0.45 ? "#ffffff" : defaultInk,
        borderRadius: 10,
        padding: 14,
        alignment: "left",
      });
      elementRoles[navId] = "nav";
      borderColors[navId] = "#e6e3da";
      continue;
    }

    // Classify Colored Card / Content Section Panel (e.g. split panel or card surface)
    if (isSolidFill && ((wRatio >= 0.24 && hRatio >= 0.14) || (wRatio >= 0.45 && h >= 110))) {
      cardCounter += 1;
      const cardId = `recon-card-${cardCounter}`;
      const cardInk = regLum >= 0.55 ? "#111622" : "#ffffff";
      elements.push({
        id: cardId,
        type: "container",
        text: `Reconstructed Section Card #${cardCounter}`,
        x,
        y,
        width: w,
        height: h,
        backgroundColor: avgHex,
        color: cardInk,
        borderRadius: 14,
        padding: 20,
        alignment: "left",
      });
      elementRoles[cardId] = cardCounter === 1 ? "hero" : "card";
      continue;
    }

    // Classify Solid CTA / Action Button
    const isButtonDimensions = w >= 68 && w <= Math.max(360, originalWidth * 0.42) && h >= 22 && h <= 86;
    if (isSolidFill && isButtonDimensions) {
      ctaCounter += 1;
      const btnId = ctaCounter === 1 ? "recon-primary-cta" : `recon-cta-${ctaCounter}`;
      const btnInk = regLum >= 0.58 ? "#111622" : "#ffffff";
      const matchedButtonOcr = options?.ocrBlocks?.find(
        (b) => b.x >= x - 20 && b.x <= x + w + 20 && b.y >= y - 16 && b.y <= y + h + 16,
      );
      elements.push({
        id: btnId,
        type: "button",
        text: matchedButtonOcr?.text ?? `Detected action region #${ctaCounter} (text not recognized)`,
        x,
        y,
        width: w,
        height: h,
        fontSize: Math.max(13, Math.min(18, Math.round(h * 0.36))),
        fontWeight: 600,
        color: btnInk,
        backgroundColor: avgHex,
        borderRadius: Math.min(20, Math.max(6, Math.round(h * 0.22))),
        padding: Math.max(6, Math.round(h * 0.24)),
        alignment: "center",
      });
      elementRoles[btnId] = ctaCounter === 1 ? "cta" : "control";
      continue;
    }

    // Classify Heading vs Body Typography Bands
    if (w >= 64 && (avgEdge > 0.08 || rgbDistance(avgR, avgG, avgB, bgR, bgG, bgB) > 26)) {
      const matchedOcr = options?.ocrBlocks?.find(
        (b) => Math.abs(b.y - y) < 36 && Math.abs(b.x - x) < 80,
      );
      if (h >= 34 && headingCounter < 3) {
        headingCounter += 1;
        const headingId = `recon-heading-${headingCounter}`;
        elements.push({
          id: headingId,
          type: "text",
          text: matchedOcr?.text ?? `Reconstructed Headline Block #${headingCounter}`,
          x,
          y,
          width: w,
          height: h,
          fontSize: Math.max(22, Math.min(44, Math.round(h * 0.62))),
          fontWeight: 700,
          color: defaultInk,
          backgroundColor: "transparent",
          alignment: "left",
        });
        elementRoles[headingId] = "heading";
      } else if (bodyCounter < 5) {
        bodyCounter += 1;
        const bodyId = `recon-body-${bodyCounter}`;
        elements.push({
          id: bodyId,
          type: "text",
          text: matchedOcr?.text ?? `Reconstructed supporting copy block #${bodyCounter}`,
          x,
          y,
          width: w,
          height: h,
          fontSize: Math.max(13, Math.min(18, Math.round(h * 0.5))),
          fontWeight: 400,
          color: mutedInk,
          backgroundColor: "transparent",
          alignment: "left",
        });
        elementRoles[bodyId] = "paragraph";
      }
    }
  }

  // Require at least 2 meaningful structured elements (and reject ultra-noisy non-UI photos)
  const hasRealContent = elements.some((el) => el.type === "text" || el.type === "button");
  if (elements.length < 2 || !hasRealContent || (edgeRatio > 0.72 && ctaCounter === 0 && cardCounter === 0)) {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0.22,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  const confidence = Number(
    Math.min(
      0.88,
      0.48 +
        Math.min(0.2, elements.length * 0.03) +
        (ctaCounter > 0 ? 0.1 : 0) +
        (cardCounter > 0 ? 0.06 : 0) +
        (navAdded ? 0.05 : 0),
    ).toFixed(2),
  );

  const safeProj = (options?.projectId ?? "proj").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
  const document: EditorDocument = {
    id: `doc-shot-${safeProj}-${Date.now()}`,
    width: originalWidth,
    height: originalHeight,
    backgroundColor,
    source: "screenshot-reconstruction",
    ...(options?.designInputId ? { sourceDesignInputId: options.designInputId } : {}),
    reconstruction: {
      source: "screenshot-reconstruction",
      confidence,
      extractedElementCount: elements.length,
      method: "canvas-layout-region-reconstruction",
      ...(options?.sourceLabel ? { pageTitle: options.sourceLabel } : {}),
      limitationNote:
        "Layout hierarchy, colors, containers, and CTA dimensions reconstructed from screenshot pixels. Unrecognized copy uses labeled reconstruction blocks because Vision OCR is not enabled.",
      elementRoles,
      borderColors,
    },
    elements,
  };

  return {
    supported: true,
    source: "screenshot-reconstruction",
    confidence,
    document,
  };
}

/**
 * Browser-side convenience wrapper decoding PNG/JPG/WEBP via HTML5 Canvas
 * and reconstructing an editable EditorDocument cleanly.
 */
export async function reconstructScreenshotFile(
  file: File,
  options?: { projectId?: string; sourceLabel?: string },
): Promise<ScreenshotReconstructionResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }

  try {
    let origW = 0;
    let origH = 0;
    let sourceDrawable: CanvasImageSource;
    let bitmap: ImageBitmap | null = null;

    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      origW = bitmap.width;
      origH = bitmap.height;
      sourceDrawable = bitmap;
    } else {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Image decode failed"));
          el.src = objectUrl;
        });
        origW = img.naturalWidth;
        origH = img.naturalHeight;
        sourceDrawable = img;
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }

    const targetW = Math.min(320, Math.max(24, origW));
    const targetH = Math.max(24, Math.round((origH / Math.max(1, origW)) * targetW));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      bitmap?.close?.();
      return {
        supported: false,
        source: "screenshot-reconstruction",
        confidence: 0,
        reason: "Editable reconstruction is not available for this input yet.",
      };
    }

    ctx.drawImage(sourceDrawable, 0, 0, targetW, targetH);
    const imageData = ctx.getImageData(0, 0, targetW, targetH);
    bitmap?.close?.();

    return reconstructFromRgbaPixels(
      imageData.data,
      targetW,
      targetH,
      origW,
      origH,
      options,
    );
  } catch {
    return {
      supported: false,
      source: "screenshot-reconstruction",
      confidence: 0,
      reason: "Editable reconstruction is not available for this input yet.",
    };
  }
}

"use client";

import type { EditorDocument } from "@/lib/domain";
import { MAX_SCREENSHOT_BYTES } from "@/lib/domain";

const MAX_OUTPUT_DIMENSION = 8192;
const MAX_OUTPUT_PIXELS = 16_000_000;

export interface RenderExportImageOptions {
  pixelRatio?: number;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(Math.max(radius, 0), width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [""];

  const lines: string[] = [];
  let line = words[0];
  for (const word of words.slice(1)) {
    const candidate = `${line} ${word}`;
    if (context.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines;
}

function renderOverlay(context: CanvasRenderingContext2D, editorDocument: EditorDocument) {
  for (const element of editorDocument.elements) {
    if (element.backgroundColor && element.backgroundColor !== "transparent") {
      context.fillStyle = element.backgroundColor;
      roundedRect(context, element.x, element.y, element.width, element.height, element.borderRadius ?? 0);
      context.fill();
    }

    if (!element.text) continue;
    const fontSize = element.fontSize ?? 16;
    const padding = element.padding ?? 0;
    context.font = `${element.fontWeight ?? 400} ${fontSize}px Arial, sans-serif`;
    context.fillStyle = element.color ?? "#202822";
    context.textBaseline = "middle";
    context.textAlign = element.alignment ?? "left";

    const textWidth = Math.max(1, element.width - padding * 2);
    const lines = wrapText(context, element.text, textWidth);
    const lineHeight = fontSize * 1.2;
    const firstLineY = element.y + element.height / 2 - ((lines.length - 1) * lineHeight) / 2;
    const textX = element.alignment === "center"
      ? element.x + element.width / 2
      : element.alignment === "right"
        ? element.x + element.width - padding
        : element.x + padding;

    lines.forEach((line, index) => context.fillText(line, textX, firstLineY + index * lineHeight, textWidth));
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/jpeg" | "image/png",
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Unable to create an image of the edited design."));
    }, mimeType, quality);
  });
}

async function renderEditorCanvas(
  source: File | null,
  editorDocument: EditorDocument,
  options?: RenderExportImageOptions,
): Promise<HTMLCanvasElement> {
  if (!Number.isFinite(editorDocument.width) || !Number.isFinite(editorDocument.height) ||
    editorDocument.width <= 0 || editorDocument.height <= 0) {
    throw new Error("The editor document has invalid dimensions and cannot be rendered.");
  }

  let bitmap: ImageBitmap | null = null;
  if (source) {
    bitmap = await createImageBitmap(source).catch(() => {
      throw new Error("Unable to read the original design image.");
    });
  }

  try {
    const canvas = globalThis.document.createElement("canvas");
    const dpr = typeof window !== "undefined" && window.devicePixelRatio ? window.devicePixelRatio : 1;
    const requestedRatio = options?.pixelRatio ?? Math.max(1, Math.min(dpr, 3));
    const scale = Math.min(
      requestedRatio,
      MAX_OUTPUT_DIMENSION / editorDocument.width,
      MAX_OUTPUT_DIMENSION / editorDocument.height,
      Math.sqrt(MAX_OUTPUT_PIXELS / (editorDocument.width * editorDocument.height)),
    );
    canvas.width = Math.max(1, Math.round(editorDocument.width * scale));
    canvas.height = Math.max(1, Math.round(editorDocument.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not prepare the edited design.");

    context.scale(scale, scale);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = editorDocument.backgroundColor;
    context.fillRect(0, 0, editorDocument.width, editorDocument.height);
    if (bitmap) context.drawImage(bitmap, 0, 0, editorDocument.width, editorDocument.height);
    renderOverlay(context, editorDocument);
    return canvas;
  } finally {
    bitmap?.close();
  }
}

export async function renderEditorExportImage(
  source: File | null,
  editorDocument: EditorDocument,
  mimeType: "image/jpeg" | "image/png",
  options?: RenderExportImageOptions,
): Promise<Blob> {
  const canvas = await renderEditorCanvas(source, editorDocument, options);
  const blob = await canvasToBlob(canvas, mimeType, mimeType === "image/jpeg" ? 0.95 : undefined);
  if (blob.type !== mimeType) {
    throw new Error(`Your browser could not create the requested ${mimeType === "image/jpeg" ? "JPG" : "PNG"} format.`);
  }
  return blob;
}

export async function renderAuditImage(source: File, editorDocument: EditorDocument): Promise<File> {
  const canvas = await renderEditorCanvas(source, editorDocument, { pixelRatio: 1 });
  let blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
  for (const quality of [0.8, 0.7, 0.6]) {
    if (blob.size <= MAX_SCREENSHOT_BYTES) break;
    blob = await canvasToBlob(canvas, "image/jpeg", quality);
  }
  if (blob.size > MAX_SCREENSHOT_BYTES) {
    throw new Error("The edited screenshot exceeds the 8 MB audit limit. Reduce the screenshot dimensions and try again.");
  }
  return new File([blob], "gocara-edited-design.jpg", { type: "image/jpeg" });
}

import { inflateSync } from "node:zlib";
import { reconstructFromRgbaPixels, type ScreenshotReconstructionResult } from "../reconstruction/screenshot-reconstructor.ts";

export interface DecodedPngColorStat {
  hex: string;
  coveragePercent: number;
  saturation: number;
  luminance: number;
  r: number;
  g: number;
  b: number;
}

export interface DecodedPngAnalysis {
  supported: boolean;
  width: number;
  height: number;
  gridWidth: number;
  gridHeight: number;
  gridPixels?: Uint8ClampedArray;
  dominantBackgroundHex?: string;
  colorDistribution: DecodedPngColorStat[];
  reconstruction?: ScreenshotReconstructionResult;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) * 16777216) +
    (((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0))
  );
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0").toUpperCase();
}

export function rgbToHexUpper(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

export function computeRgbSaturationAndLuminance(r: number, g: number, b: number): {
  saturation: number;
  luminance: number;
} {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  // Require meaningful RGB chroma alongside HSV ratio so pale off-whites (#FCFBF7) stay near-neutral
  const hsvSat = max === 0 ? 0 : d / max;
  const saturation = d < 0.12 ? d : hsvSat;

  const linear = [rn, gn, bn].map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
  return {
    saturation: Number(saturation.toFixed(3)),
    luminance: Number(luminance.toFixed(4)),
  };
}

/**
 * Pure-Node PNG pixel decoder + color distribution sampler.
 * Supports non-interlaced 8-bit PNG color types 0 (grayscale), 2 (RGB), 3 (indexed palette),
 * 4 (grayscale+alpha), and 6 (RGBA). Safely degrades if non-PNG or unsupported encoding.
 */
export function analyzePngBytes(
  bytes: Uint8Array,
  options?: { projectId?: string; sourceLabel?: string; maxSampleWidth?: number; maxSampleHeight?: number },
): DecodedPngAnalysis {
  if (bytes.length < 33 || !PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)) {
    return { supported: false, width: 0, height: 0, gridWidth: 0, gridHeight: 0, colorDistribution: [] };
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    const chunk = bytes.subarray(dataStart, dataEnd);
    if (type === "IHDR" && chunk.length >= 13) {
      width = readUint32BE(chunk, 0);
      height = readUint32BE(chunk, 4);
      bitDepth = chunk[8] ?? 0;
      colorType = chunk[9] ?? 0;
      interlace = chunk[12] ?? 0;
    } else if (type === "PLTE") {
      palette = chunk;
    } else if (type === "IDAT") {
      idatChunks.push(chunk);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (
    width <= 0 ||
    height <= 0 ||
    width > 12000 ||
    height > 12000 ||
    width * height > 36_000_000 ||
    bitDepth !== 8 ||
    interlace !== 0 ||
    idatChunks.length === 0
  ) {
    return { supported: false, width, height, gridWidth: 0, gridHeight: 0, colorDistribution: [] };
  }

  const channels =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 || colorType === 3 ? 1 : 0;
  if (channels === 0 || (colorType === 3 && !palette)) {
    return { supported: false, width, height, gridWidth: 0, gridHeight: 0, colorDistribution: [] };
  }

  const totalIdatLen = idatChunks.reduce((sum, c) => sum + c.length, 0);
  const compressed = new Uint8Array(totalIdatLen);
  let copyPos = 0;
  for (const chunk of idatChunks) {
    compressed.set(chunk, copyPos);
    copyPos += chunk.length;
  }

  let inflated: Uint8Array;
  try {
    inflated = new Uint8Array(inflateSync(compressed));
  } catch {
    return { supported: false, width, height, gridWidth: 0, gridHeight: 0, colorDistribution: [] };
  }

  const stride = width * channels;
  const expectedLength = height * (stride + 1);
  if (inflated.length < expectedLength) {
    return { supported: false, width, height, gridWidth: 0, gridHeight: 0, colorDistribution: [] };
  }

  // Reconstruct scanlines (PNG filters 0..4)
  const raw = new Uint8Array(height * stride);
  for (let row = 0; row < height; row += 1) {
    const filterType = inflated[row * (stride + 1)] ?? 0;
    const srcStart = row * (stride + 1) + 1;
    const dstStart = row * stride;
    const prevStart = (row - 1) * stride;

    for (let col = 0; col < stride; col += 1) {
      const x = inflated[srcStart + col] ?? 0;
      const a = col >= channels ? raw[dstStart + col - channels]! : 0;
      const b = row > 0 ? raw[prevStart + col]! : 0;
      const c = row > 0 && col >= channels ? raw[prevStart + col - channels]! : 0;

      let recon = x;
      if (filterType === 1) recon = (x + a) & 0xff;
      else if (filterType === 2) recon = (x + b) & 0xff;
      else if (filterType === 3) recon = (x + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) recon = (x + paethPredictor(a, b, c)) & 0xff;
      raw[dstStart + col] = recon;
    }
  }

  // Downsample into grid for color statistics & region reconstruction
  const maxW = options?.maxSampleWidth ?? 240;
  const maxH = options?.maxSampleHeight ?? 180;
  const scale = Math.min(1, maxW / width, maxH / height);
  const gridWidth = Math.max(16, Math.round(width * scale));
  const gridHeight = Math.max(16, Math.round(height * scale));
  const gridPixels = new Uint8ClampedArray(gridWidth * gridHeight * 4);

  const buckets = new Map<string, { count: number; sumR: number; sumG: number; sumB: number }>();

  for (let gy = 0; gy < gridHeight; gy += 1) {
    const sy = Math.min(height - 1, Math.floor((gy / gridHeight) * height));
    for (let gx = 0; gx < gridWidth; gx += 1) {
      const sx = Math.min(width - 1, Math.floor((gx / gridWidth) * width));
      const pIdx = sy * stride + sx * channels;

      let r = 255;
      let g = 255;
      let b = 255;
      let a = 255;

      if (colorType === 6) {
        r = raw[pIdx] ?? 0;
        g = raw[pIdx + 1] ?? 0;
        b = raw[pIdx + 2] ?? 0;
        a = raw[pIdx + 3] ?? 255;
      } else if (colorType === 2) {
        r = raw[pIdx] ?? 0;
        g = raw[pIdx + 1] ?? 0;
        b = raw[pIdx + 2] ?? 0;
      } else if (colorType === 0) {
        r = g = b = raw[pIdx] ?? 0;
      } else if (colorType === 4) {
        r = g = b = raw[pIdx] ?? 0;
        a = raw[pIdx + 1] ?? 255;
      } else if (colorType === 3 && palette) {
        const palIdx = (raw[pIdx] ?? 0) * 3;
        r = palette[palIdx] ?? 0;
        g = palette[palIdx + 1] ?? 0;
        b = palette[palIdx + 2] ?? 0;
      }

      const outIdx = (gy * gridWidth + gx) * 4;
      gridPixels[outIdx] = r;
      gridPixels[outIdx + 1] = g;
      gridPixels[outIdx + 2] = b;
      gridPixels[outIdx + 3] = a;

      if (a >= 32) {
        // Bucket quantized to 8px step per channel (~32 bins) while keeping exact average
        const key = `${r >> 3}-${g >> 3}-${b >> 3}`;
        const prev = buckets.get(key);
        if (prev) {
          prev.count += 1;
          prev.sumR += r;
          prev.sumG += g;
          prev.sumB += b;
        } else {
          buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
        }
      }
    }
  }

  const totalPixels = Math.max(
    1,
    Array.from(buckets.values()).reduce((s, item) => s + item.count, 0),
  );
  const colorDistribution: DecodedPngColorStat[] = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((bucket) => {
      const r = Math.round(bucket.sumR / bucket.count);
      const g = Math.round(bucket.sumG / bucket.count);
      const b = Math.round(bucket.sumB / bucket.count);
      const { saturation, luminance } = computeRgbSaturationAndLuminance(r, g, b);
      return {
        hex: rgbToHexUpper(r, g, b),
        coveragePercent: Math.round((bucket.count / totalPixels) * 100),
        saturation,
        luminance,
        r,
        g,
        b,
      };
    });

  const reconstruction = reconstructFromRgbaPixels(gridPixels, gridWidth, gridHeight, width, height, {
    projectId: options?.projectId,
    sourceLabel: options?.sourceLabel,
  });

  return {
    supported: true,
    width,
    height,
    gridWidth,
    gridHeight,
    gridPixels,
    dominantBackgroundHex: colorDistribution[0]?.hex,
    colorDistribution,
    reconstruction,
  };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeUint16LE(view: DataView, offset: number, val: number): void {
  view.setUint16(offset, val & 0xffff, true);
}

function writeUint32LE(view: DataView, offset: number, val: number): void {
  view.setUint32(offset, val >>> 0, true);
}

export interface ZipEntryInput {
  path: string;
  content: string;
}

/**
 * Builds a valid standard PKZIP archive (STORE method with IEEE 802.3 CRC-32 checksums).
 * Works identically in Node.js and browser environments without native or external dependencies.
 */
export function createZipArchive(
  entries: ReadonlyArray<ZipEntryInput>,
  rootFolder = "gocara-export",
): Uint8Array {
  const encoder = new TextEncoder();
  const safeRoot = rootFolder.replace(/^\/+|\/+$/g, "").replace(/\.\./g, "") || "gocara-export";

  interface PreparedEntry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    offset: number;
  }

  const prepared: PreparedEntry[] = [];
  let runningOffset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, "").replace(/\.\./g, "");
    if (!cleanPath) continue;
    const fullName = `${safeRoot}/${cleanPath}`;
    const nameBytes = encoder.encode(fullName);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);
    prepared.push({
      nameBytes,
      dataBytes,
      crc,
      offset: runningOffset,
    });
    runningOffset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralDirectoryParts: Uint8Array[] = [];
  let centralDirSize = 0;

  for (const item of prepared) {
    const cd = new Uint8Array(46 + item.nameBytes.length);
    const view = new DataView(cd.buffer);
    writeUint32LE(view, 0, 0x02014b50); // Central file header signature
    writeUint16LE(view, 4, 20); // Version made by
    writeUint16LE(view, 6, 20); // Version needed
    writeUint16LE(view, 8, 0x0800); // UTF-8 filename flag
    writeUint16LE(view, 10, 0); // STORE compression
    writeUint16LE(view, 12, 0);
    writeUint16LE(view, 14, 0);
    writeUint32LE(view, 16, item.crc);
    writeUint32LE(view, 20, item.dataBytes.length);
    writeUint32LE(view, 24, item.dataBytes.length);
    writeUint16LE(view, 28, item.nameBytes.length);
    writeUint16LE(view, 30, 0);
    writeUint16LE(view, 32, 0);
    writeUint16LE(view, 34, 0);
    writeUint16LE(view, 36, 0);
    writeUint32LE(view, 38, 0);
    writeUint32LE(view, 42, item.offset);
    cd.set(item.nameBytes, 46);
    centralDirectoryParts.push(cd);
    centralDirSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  writeUint32LE(eocdView, 0, 0x06054b50); // End of central directory
  writeUint16LE(eocdView, 4, 0);
  writeUint16LE(eocdView, 6, 0);
  writeUint16LE(eocdView, 8, prepared.length);
  writeUint16LE(eocdView, 10, prepared.length);
  writeUint32LE(eocdView, 12, centralDirSize);
  writeUint32LE(eocdView, 16, runningOffset);
  writeUint16LE(eocdView, 20, 0);

  const totalSize = runningOffset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;

  for (const item of prepared) {
    const local = new Uint8Array(30);
    const view = new DataView(local.buffer);
    writeUint32LE(view, 0, 0x04034b50); // Local file header
    writeUint16LE(view, 4, 20);
    writeUint16LE(view, 6, 0x0800);
    writeUint16LE(view, 8, 0);
    writeUint16LE(view, 10, 0);
    writeUint16LE(view, 12, 0);
    writeUint32LE(view, 14, item.crc);
    writeUint32LE(view, 18, item.dataBytes.length);
    writeUint32LE(view, 22, item.dataBytes.length);
    writeUint16LE(view, 26, item.nameBytes.length);
    writeUint16LE(view, 28, 0);

    output.set(local, cursor);
    cursor += 30;
    output.set(item.nameBytes, cursor);
    cursor += item.nameBytes.length;
    output.set(item.dataBytes, cursor);
    cursor += item.dataBytes.length;
  }

  for (const cdPart of centralDirectoryParts) {
    output.set(cdPart, cursor);
    cursor += cdPart.length;
  }

  output.set(eocd, cursor);
  return output;
}

/**
 * Inspects stored PKZIP central directory filenames for verification and testing.
 */
export function parseZipEntryNames(zipBytes: Uint8Array): string[] {
  const decoder = new TextDecoder();
  const names: string[] = [];
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

  // Locate EOCD
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return names;

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdCursor = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < entryCount && cdCursor + 46 <= zipBytes.length; i++) {
    if (view.getUint32(cdCursor, true) !== 0x02014b50) break;
    const nameLen = view.getUint16(cdCursor + 28, true);
    const extraLen = view.getUint16(cdCursor + 30, true);
    const commentLen = view.getUint16(cdCursor + 32, true);
    const nameSlice = zipBytes.slice(cdCursor + 46, cdCursor + 46 + nameLen);
    names.push(decoder.decode(nameSlice));
    cdCursor += 46 + nameLen + extraLen + commentLen;
  }

  return names;
}

import { crc32, deflateSync, inflateSync } from 'node:zlib';

export interface PngHeader {
  width: number;
  height: number;
  bitDepth: number;
  colourType: number;
}

export const RGBA_COLOUR_TYPE = 6;

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// The signature, then the IHDR chunk up to and including the colour type.
const HEADER_LENGTH = 26;

/** Reads the fixed-position fields of the IHDR chunk. Returns `null` if the file is not a PNG. */
export function readPngHeader(bytes: Buffer): PngHeader | null {
  if (bytes.length < HEADER_LENGTH) return null;
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) return null;
  if (bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    bitDepth: bytes.readUInt8(24),
    colourType: bytes.readUInt8(25),
  };
}

/** An image of 4 bytes a pixel, row by row from the top. */
export interface RgbaImage {
  width: number;
  height: number;
  pixels: Buffer;
}

const BYTES = 4;

export function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** The data of all chunks of one type, joined. */
function chunkData(bytes: Buffer, wanted: string): Buffer {
  const found: Buffer[] = [];
  for (let at = SIGNATURE.length; at + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(at);
    if (bytes.toString('latin1', at + 4, at + 8) === wanted) {
      found.push(bytes.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  return Buffer.concat(found);
}

/** The "Paeth" prediction of the PNG format, from the bytes left, above and above left. */
function paeth(left: number, up: number, corner: number): number {
  const guess = left + up - corner;
  const toLeft = Math.abs(guess - left);
  const toUp = Math.abs(guess - up);
  const toCorner = Math.abs(guess - corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

/** Reads an 8-bit RGBA PNG without interlacing. Returns `null` for anything else. */
export function decodeRgba(bytes: Buffer): RgbaImage | null {
  const header = readPngHeader(bytes);
  if (header?.bitDepth !== 8 || header.colourType !== RGBA_COLOUR_TYPE) return null;
  // The last byte of the header chunk names the interlacing.
  if (bytes.readUInt8(28) !== 0) return null;

  const { width, height } = header;
  const stride = width * BYTES;
  const data = inflateSync(chunkData(bytes, 'IDAT'));
  if (data.length !== height * (stride + 1)) return null;

  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    // Each row begins with the filter that was applied to it.
    const filter = data.readUInt8(y * (stride + 1));
    if (filter > 4) return null;
    for (let x = 0; x < stride; x += 1) {
      const at = y * stride + x;
      const left = x >= BYTES ? pixels.readUInt8(at - BYTES) : 0;
      const up = y > 0 ? pixels.readUInt8(at - stride) : 0;
      const corner = x >= BYTES && y > 0 ? pixels.readUInt8(at - stride - BYTES) : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter] ?? 0;
      pixels.writeUInt8((data.readUInt8(y * (stride + 1) + 1 + x) + predicted) & 0xff, at);
    }
  }
  return { width, height, pixels };
}

/** Writes an 8-bit RGBA PNG without interlacing and without row filters. */
export function encodeRgba({ width, height, pixels }: RgbaImage): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(RGBA_COLOUR_TYPE, 9);

  const stride = width * BYTES;
  const data = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    pixels.copy(data, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(data, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

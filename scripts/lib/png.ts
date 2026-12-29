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

// Corrections to supplied pictures that the user approved (D-126). The supplied files stay as they are:
// only the built atlas is changed.
//
// In each supplied side picture the face looks away from the way of walking, and its eye lies against
// the dark outline, so nobody sees it. Each side picture therefore starts from the supplied picture of
// the other side, whose eye is painted over and placed one pixel further in.
import type { Rect } from './atlas.js';
import { decodeRgba, encodeRgba, type RgbaImage } from './png.js';
import type { Problem } from './report.js';

/** A pixel of a 16x16 picture, with columns and rows counted from 0. */
interface Point {
  x: number;
  y: number;
}

export interface Correction {
  key: string;
  /** The key of the supplied picture that the corrected one starts from. */
  from: string;
  /** The supplied eye, which is painted in the skin colour. */
  cover: Point;
  /** Where the eye is painted. */
  eye: Point;
  /** Where the skin colour of this version is read. */
  skin: Point;
}

const VERSIONS = [1, 2, 3, 4, 5, 6];

export const SIDE_PICTURE_CORRECTIONS: readonly Correction[] = VERSIONS.flatMap((version) => {
  const left = `player_v${String(version)}_left`;
  const right = `player_v${String(version)}_right`;
  return [
    {
      key: right,
      from: left,
      cover: { x: 5, y: 6 },
      eye: { x: 9, y: 6 },
      skin: { x: 8, y: 6 },
    },
    {
      key: left,
      from: right,
      cover: { x: 10, y: 6 },
      eye: { x: 6, y: 6 },
      skin: { x: 7, y: 6 },
    },
  ];
});

/** #14141c, opaque. */
const EYE = Buffer.from([0x14, 0x14, 0x1c, 0xff]);

const offset = (image: RgbaImage, rect: Rect, { x, y }: Point): number =>
  ((rect.y + y) * image.width + rect.x + x) * 4;

const colourAt = (image: RgbaImage, rect: Rect, point: Point): Buffer => {
  const start = offset(image, rect, point);
  return image.pixels.subarray(start, start + 4);
};

const colourName = (colour: Buffer): string =>
  colour[3] === 0 ? 'transparent' : `#${colour.subarray(0, 3).toString('hex')}`;

const place = ({ x, y }: Point): string => `(${String(x)}, ${String(y)})`;

/** What is wrong with the picture that a correction starts from. */
function unexpected(source: RgbaImage, rect: Rect, { cover, eye, skin }: Correction): string[] {
  const tone = colourAt(source, rect, skin);
  const faults: string[] = [];
  if (tone[3] !== 0xff || tone.equals(EYE)) {
    faults.push(`${place(skin)} is ${colourName(tone)}, not a skin colour`);
  }
  if (!colourAt(source, rect, cover).equals(EYE)) {
    const found = colourName(colourAt(source, rect, cover));
    faults.push(`${place(cover)} is ${found}, not the eye ${colourName(EYE)}`);
  }
  if (!colourAt(source, rect, eye).equals(tone)) {
    const found = colourName(colourAt(source, rect, eye));
    faults.push(`${place(eye)} is ${found}, not the skin ${colourName(tone)}`);
  }
  return faults;
}

export type CorrectedAtlas = { ok: true; atlas: Buffer } | { ok: false; problems: Problem[] };

const problem = (message: string): Problem => ({ check: 'V-10', message });

/**
 * Applies the corrections to a copy of the atlas. Every picture is read from the supplied atlas, so
 * two pictures may start from each other. Nothing is corrected unless every source is as expected.
 */
export function correctAtlas(
  atlas: Buffer,
  positions: ReadonlyMap<string, Rect>,
  corrections: readonly Correction[] = SIDE_PICTURE_CORRECTIONS,
): CorrectedAtlas {
  const source = decodeRgba(atlas);
  if (source === null) {
    return { ok: false, problems: [problem('the atlas is not a plain 8-bit RGBA PNG')] };
  }
  const corrected = { ...source, pixels: Buffer.from(source.pixels) };
  const problems: Problem[] = [];

  for (const correction of corrections) {
    const { key, from, cover, eye, skin } = correction;
    const to = positions.get(key);
    const start = positions.get(from);
    if (to === undefined || start === undefined) {
      const missing = to === undefined ? key : from;
      problems.push(problem(`${key} cannot be corrected: the pack has no picture ${missing}`));
      continue;
    }
    const faults = unexpected(source, start, correction);
    if (faults.length > 0) {
      const found = faults.join(', and ');
      problems.push(problem(`${key} cannot be corrected: in the supplied ${from}, ${found}`));
      continue;
    }
    for (let y = 0; y < start.h; y += 1) {
      const row = offset(source, start, { x: 0, y });
      source.pixels.copy(corrected.pixels, offset(corrected, to, { x: 0, y }), row, row + 4 * to.w);
    }
    colourAt(source, start, skin).copy(corrected.pixels, offset(corrected, to, cover));
    EYE.copy(corrected.pixels, offset(corrected, to, eye));
  }

  return problems.length > 0 ? { ok: false, problems } : { ok: true, atlas: encodeRgba(corrected) };
}

import guitarData from "./practice-guitar-data.json";

export interface ChordInfo {
  name: string;
  frets: (number | "X")[];
  fingers: (number | null)[];
  barre?: number;
  description: string;
}

const starterShapes: Record<string, ChordInfo> = {
  Am: {
    name: "A Minor",
    frets: ["X", 0, 2, 2, 1, 0],
    fingers: [null, null, 2, 3, 1, null],
    description: "Middle on D-2, Ring on G-2, Index on B-1"
  },
  C: {
    name: "C Major",
    frets: ["X", 3, 2, 0, 1, 0],
    fingers: [null, 3, 2, null, 1, null],
    description: "Ring on A-3, Middle on D-2, Index on B-1"
  },
  G: {
    name: "G Major",
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, null, null, null, 3],
    description: "Middle on low E-3, Index on A-2, Ring on high E-3"
  },
  Em: {
    name: "E Minor",
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [null, 2, 3, null, null, null],
    description: "Middle on A-2, Ring on D-2"
  },
  E: {
    name: "E Major",
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [null, 2, 3, 1, null, null],
    description: "Middle on A-2, Ring on D-2, Index on G-1"
  },
  A: {
    name: "A Major",
    frets: ["X", 0, 2, 2, 2, 0],
    fingers: [null, null, 1, 2, 3, null],
    description: "Index on D-2, Middle on G-2, Ring on B-2"
  },
  Dm: {
    name: "D Minor",
    frets: ["X", "X", 0, 2, 3, 1],
    fingers: [null, null, null, 2, 3, 1],
    description: "Middle on G-2, Ring on B-3, Index on high E-1"
  },
  Bm: {
    name: "B Minor",
    frets: ["X", 2, 4, 4, 3, 2],
    fingers: [null, 1, 3, 4, 2, 1],
    barre: 2,
    description: "Index barres fret 2, Ring on D-4, Pinky on G-4, Middle on B-3"
  },
  D: {
    name: "D Major",
    frets: ["X", "X", 0, 2, 3, 2],
    fingers: [null, null, null, 1, 3, 2],
    description: "Index on G-2, Ring on B-3, Middle on high E-2"
  },
  F: {
    name: "F Major",
    frets: [1, 3, 3, 2, 1, 1],
    fingers: [1, 3, 4, 2, 1, 1],
    barre: 1,
    description: "Index barres fret 1, Ring on A-3, Pinky on D-3, Middle on G-2"
  }
};

Object.assign(starterShapes, {
  "F#": { name: "F# Major", frets: [2, 4, 4, 3, 2, 2], fingers: [1, 3, 4, 2, 1, 1], barre: 2, description: "Index barres fret 2." },
  D7: { name: "D Dominant Seventh", frets: ["X", "X", 0, 2, 1, 2], fingers: [null, null, null, 2, 1, 3], description: "Index on B-1. Middle and ring on G-2 and high E-2." },
  A7: { name: "A Dominant Seventh", frets: ["X", 0, 2, 0, 2, 0], fingers: [null, null, 2, null, 3, null], description: "Middle on D-2 and ring on B-2." },
  E7: { name: "E Dominant Seventh", frets: [0, 2, 0, 1, 0, 0], fingers: [null, 2, null, 1, null, null], description: "Middle on A-2 and index on G-1." },
  Cmaj7: { name: "C Major Seventh", frets: ["X", 3, 2, 0, 0, 0], fingers: [null, 3, 2, null, null, null], description: "Ring on A-3 and middle on D-2." },
  Am7: { name: "A Minor Seventh", frets: ["X", 0, 2, 0, 1, 0], fingers: [null, null, 2, null, 1, null], description: "Middle on D-2 and index on B-1." },
  Em7: { name: "E Minor Seventh", frets: [0, 2, 0, 0, 3, 0], fingers: [null, 1, null, null, 3, null], description: "Index on A-2 and ring on B-3." },
  Asus2: { name: "A Suspended Second", frets: ["X", 0, 2, 2, 0, 0], fingers: [null, null, 1, 2, null, null], description: "Index on D-2 and middle on G-2." },
  Dsus4: { name: "D Suspended Fourth", frets: ["X", "X", 0, 2, 3, 3], fingers: [null, null, null, 1, 3, 4], description: "Index on G-2, ring on B-3, pinky on high E-3." },
  Cadd9: { name: "C Add Nine", frets: ["X", 3, 2, 0, 3, 3], fingers: [null, 2, 1, null, 3, 4], description: "Middle on A-3, index on D-2, ring on B-3, pinky on high E-3." },
  E5: { name: "E Power Chord", frets: [0, 2, 2, "X", "X", "X"], fingers: [null, 1, 3, null, null, null], description: "Index on A-2 and ring on D-2. Play the three low strings." },
  A5: { name: "A Power Chord", frets: ["X", 0, 2, 2, "X", "X"], fingers: [null, null, 1, 3, null, null], description: "Index on D-2 and ring on G-2. Play A, D, and G." },
} satisfies Record<string, ChordInfo>);


type RawPosition = [number[], number[], number, number[]];
type RawChord = [string, string, RawPosition[]];
type Variation = { id: string; label: string; shape: ChordInfo };

const roots = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const rootOffsets: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function rootIndex(note: string) {
  return (rootOffsets[note[0].toUpperCase()] + [...note.slice(1)].reduce((offset, sign) => offset + (sign === "#" ? 1 : -1), 0) + 12) % 12;
}

export function normalizePracticeChord(symbol: string) {
  const match = symbol.trim().replaceAll("\u266f", "#").replaceAll("\u266d", "b")
    .match(/^([A-Ga-g][#b]{0,2})(.*?)(?:\/([A-Ga-g][#b]{0,2}))?$/);
  if (!match) return "";
  const [, root, quality, bass] = match;
  const suffix = quality.replace(/\(([^(),]+)\)/g, "$1").replaceAll(/\s/g, "").replaceAll("\u2212", "-")
    .replace(/^(?:M|Maj|MAJ|\u0394)(?=\d|$)/, "maj")
    .replace(/^minor|^min|^-/, "m")
    .replace(/(?:^\u00f8(?:7)?$|^m7-5$)/, "m7b5")
    .replace(/^[\u00b0o]/, "dim")
    .replace(/^\+([79])?$/, (_, n) => "aug" + (n ?? ""))
    .replace(/^6\/9$/, "69").replace(/^m6\/9$/, "m69")
    .replace(/^7#5$/, "aug7").replace(/^9#5$/, "aug9")
    .replace(/^major$|^maj$/, "");
  const pitch = rootIndex(root);
  const low = bass ? rootIndex(bass) : pitch;
  return roots[pitch] + suffix + (low === pitch ? "" : "/" + roots[low]);
}

function frettedShape(symbol: string, [relative, fingering, base, barres]: RawPosition): ChordInfo | null {
  if (!Number.isInteger(base) || base < 1 || relative.length !== 6 || fingering.length !== 6
    || relative.some((fret) => !Number.isInteger(fret) || fret < -1 || fret + base - 1 > 24)
    || fingering.some((finger, index) => !Number.isInteger(finger) || finger < (relative[index] > 0 ? 1 : 0) || finger > 4)) return null;
  const frets = relative.map((fret) => fret < 0 ? "X" as const : fret === 0 ? 0 : fret + base - 1);
  const fingers = fingering.map((finger, index) => relative[index] > 0 ? finger : null);
  const barre = barres.map((fret) => fret + base - 1).find((fret) =>
    frets.filter((value, index) => value === fret && fingers[index] === 1).length >= 2);
  return { name: symbol, frets, fingers, barre, description: "Frets are listed from low E to high E." };
}

const catalog = new Map<string, Variation[]>();
const guitarTuning = [40, 45, 50, 55, 59, 64];

function bassIndex(shape: ChordInfo) {
  return Math.min(...shape.frets.flatMap((fret, string) =>
    fret === "X" ? [] : [guitarTuning[string] + fret])) % 12;
}

function addVariation(symbol: string, shape: ChordInfo, id?: string, label?: string) {
  const list = catalog.get(symbol) ?? [];
  if (list.some(({ shape: existing }) => existing.frets.every((fret, i) => fret === shape.frets[i] && existing.fingers[i] === shape.fingers[i]))) return;
  const firstFret = Math.min(...shape.frets.filter((fret): fret is number => typeof fret === "number" && fret > 0));
  const kind = shape.barre ? "Barre" : shape.frets.includes(0) ? "Open" : "Fretted";
  list.push({
    id: id ?? (list.length ? "voicing-" + shape.frets.join(".") + "-" + shape.fingers.join(".") : "default"),
    label: label ?? (Number.isFinite(firstFret) ? kind + " · Fret " + firstFret + " · Shape " + (list.length + 1) : "Open strings"),
    shape,
  });
  catalog.set(symbol, list);
}

for (const [symbol, shape] of Object.entries(starterShapes)) {
  addVariation(symbol, shape, "default");
}
addVariation("G", { ...starterShapes.G, frets: [3, 2, 0, 0, 3, 3], fingers: [2, 1, null, null, 3, 4], description: "Middle on low E-3, index on A-2, ring on B-3, pinky on high E-3." }, "four-finger", "Four-finger shape");
addVariation("F", { ...starterShapes.F, frets: ["X", "X", 3, 2, 1, 1], fingers: [null, null, 3, 2, 1, 1], description: "Barre the two high strings at fret 1, middle on G-2, ring on D-3." }, "small", "Four-string shape");

for (const [root, quality, positions] of guitarData as RawChord[]) {
  const symbol = normalizePracticeChord(root + quality);
  if (!symbol) continue;
  for (const position of positions) {
    const shape = frettedShape(symbol, position);
    const bass = symbol.split("/")[1];
    if (shape && (!bass || rootIndex(bass) === bassIndex(shape))) addVariation(symbol, shape);
  }
}

export const CHORDS: Record<string, ChordInfo> = Object.fromEntries(
  [...catalog].map(([symbol, variations]) => [symbol, variations[0].shape]),
);

const derivedInversions = new Map<string, Variation[]>();

// An unused lower open string can supply a slash bass without changing the upper voicing.
function withOpenBass(shape: ChordInfo, bass: number): ChordInfo | null {
  const string = guitarTuning.findIndex((note, index) => note % 12 === bass && shape.frets[index] === "X");
  if (string < 0 || shape.frets.slice(0, string).some((fret) => fret !== "X")) return null;
  const frets = [...shape.frets];
  frets[string] = 0;
  const lower = { ...shape, frets };
  return bassIndex(lower) === bass ? lower : null;
}

export function chordVariations(symbol: string): Variation[] {
  const key = normalizePracticeChord(symbol);
  const exact = catalog.get(key);
  if (exact) return exact;
  const [base, bass] = key.split("/");
  if (!bass || !catalog.has(base)) return [];
  const cached = derivedInversions.get(key);
  if (cached) return cached;
  const bassPitch = rootIndex(bass);
  const baseShapes = catalog.get(base) ?? [];
  const existing = baseShapes.filter(({ shape }) => bassIndex(shape) === bassPitch);
  const augmented = baseShapes.flatMap(({ shape, id, label }) => {
    const inversion = withOpenBass(shape, bassPitch);
    return inversion ? [{ id: "open-bass-" + id, label: label + " · " + bass + " bass", shape: { ...inversion, name: key, description: "The lowest note is the open " + bass + " string." } }] : [];
  });
  const matches = [...existing, ...augmented].map((choice, index) => ({ ...choice, id: index ? choice.id : "default" }));
  if (matches.length) derivedInversions.set(key, matches);
  return matches;
}

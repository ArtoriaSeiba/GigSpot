export interface ChordInfo {
  name: string;
  frets: (number | "X")[];
  fingers: (number | null)[];
  barre?: number;
  description: string;
}

export const CHORDS: Record<string, ChordInfo> = {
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

Object.assign(CHORDS, {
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

export function chordVariations(symbol: string): { id: string; label: string; shape: ChordInfo }[] {
  if (symbol === "Gb" || symbol === "F♯" || symbol === "G♭") symbol = "F#";
  if (!Object.hasOwn(CHORDS, symbol)) return [];
  const choices = [{ id: "default", label: CHORDS[symbol].barre ? "Barre Shape" : "Open Shape", shape: CHORDS[symbol] }];
  if (symbol === "G") choices.push({
    id: "four-finger", label: "Four-Finger Shape",
    shape: { ...CHORDS.G, frets: [3, 2, 0, 0, 3, 3], fingers: [2, 1, null, null, 3, 4], description: "Middle on low E-3, index on A-2, ring on B-3, pinky on high E-3." },
  });
  if (symbol === "F") choices.push({
    id: "small", label: "Four-String Shape",
    shape: { ...CHORDS.F, frets: ["X", "X", 3, 2, 1, 1], fingers: [null, null, 3, 2, 1, 1], description: "Barre the two high strings at fret 1, middle on G-2, ring on D-3." },
  });
  return choices;
}


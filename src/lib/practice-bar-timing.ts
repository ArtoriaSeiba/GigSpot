export const practiceMeters = { "2/4": 2, "3/4": 3, "4/4": 4, "5/4": 5, "6/8": 6, "7/8": 7 } as const;
export type PracticeMeter = keyof typeof practiceMeters;
export type ChordStart = { bar: number; beat: number };
export type BarTiming = { meter: PracticeMeter; starts: number[]; length: number };
export type SongTiming = { defaultMeter: PracticeMeter; sections: { meter: PracticeMeter | null; holds: number[] }[] };
export type ClickSection = { beatsPerBar: number; length?: number; beatTicks?: 2 | 4 };

// Each clock tick is a sixteenth note at the practice BPM.
export function practiceClickTimeline(sections: ClickSection[], countInBars: number, loop: boolean) {
  const countIn = countInBars * sections[0].beatsPerBar * (sections[0].beatTicks ?? 4);
  let end = 0;
  let barOrigin = 0;
  const timeline = sections.map((section, index) => {
    const start = end;
    const beatTicks = section.beatTicks ?? 4;
    const previous = sections[index - 1];
    if (previous && (previous.beatsPerBar !== section.beatsPerBar || (previous.beatTicks ?? 4) !== beatTicks)) barOrigin = start;
    end += (section.length ?? Infinity) * beatTicks;
    return { ...section, start, end, beatTicks, barOrigin };
  });
  return {
    limit: loop ? Infinity : countIn + end,
    at(tick: number) {
      const counting = tick < countIn;
      const elapsed = counting ? tick : loop ? (tick - countIn) % end : tick - countIn;
      const index = counting ? 0 : timeline.findIndex((section) => elapsed < section.end);
      const section = timeline[index];
      return {
        section: index,
        beat: (elapsed - section.start) / section.beatTicks,
        pulseBeat: (elapsed - section.barOrigin) / section.beatTicks,
        beatsPerBar: section.beatsPerBar,
        countIn: counting,
      };
    },
  };
}

export function isPracticeMeter(value: unknown): value is PracticeMeter {
  return typeof value === "string" && Object.hasOwn(practiceMeters, value);
}

export function compileBarTiming(meter: PracticeMeter, bars: number, positions: ChordStart[], extraBeats = 0, mergeable: boolean[] = []): BarTiming | null {
  const beats = practiceMeters[meter];
  if (!Number.isInteger(bars) || bars < 0 || bars > 65536 || !Number.isInteger(extraBeats * 2) || extraBeats < 0 || extraBeats >= beats) return null;
  if (positions.some(({ bar, beat }) => !Number.isInteger(bar) || bar < 1
    || !Number.isInteger(beat * 2) || beat < 1 || beat >= beats + 1)) return null;
  const starts = positions.map(({ bar, beat }) => (bar - 1) * beats + beat - 1);
  const length = bars * beats + extraBeats;
  return compileChordHolds(meter, starts.map((start, index) => (starts[index + 1] ?? length) - start), mergeable, starts[0]);
}

export function compileChordHolds(meter: PracticeMeter, holds: number[], mergeable: boolean[] = [], first = 0): BarTiming | null {
  if (first !== 0 || !holds.length) return null;
  let length = 0;
  const starts = [];
  for (const [index, hold] of holds.entries()) {
    if (!Number.isInteger(hold * 2) || hold < 0 || (hold === 0 && (!index || !mergeable[index]))) return null;
    starts.push(length);
    length += hold;
  }
  if (length > 65536 * practiceMeters[meter]) return null;
  return { meter, starts, length };
}

export function mergeableChords(chords: readonly { symbol: string }[]) {
  return chords.map(({ symbol }, index) => index > 0 && symbol === chords[index - 1].symbol);
}

export function chordAtPracticeBeat(starts: number[], beat: number) {
  let low = 0, high = starts.length;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (starts[mid] <= beat) low = mid;
    else high = mid;
  }
  return low;
}

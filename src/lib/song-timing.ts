import { compileChordHolds, isPracticeMeter, mergeableChords, type SongTiming } from "./practice-bar-timing";
import { chordSequence } from "./song-rehearsal";

export function songTimingSections(chart: ReturnType<typeof chordSequence>) {
  return chart.sections.map(({ start, label }, index) => ({
    start, label, chords: chart.chords.slice(start, chart.sections[index + 1]?.start),
  }));
}

export function timingChartKey(chart: ReturnType<typeof chordSequence>) {
  return JSON.stringify(chart.chords.map(({ symbol, section }) => [symbol, section]));
}

export function validateSongTiming(chart: ReturnType<typeof chordSequence>, value: unknown): SongTiming | null {
  if (!value || typeof value !== "object" || !("defaultMeter" in value) || !isPracticeMeter(value.defaultMeter)
    || !("sections" in value) || !Array.isArray(value.sections)) return null;
  const sections = songTimingSections(chart);
  if (!sections.length || value.sections.length !== sections.length) return null;
  const timings: SongTiming["sections"] = [];
  for (const [index, section] of sections.entries()) {
    const draft = value.sections[index];
    if (!draft || (draft.meter !== null && !isPracticeMeter(draft.meter)) || !Array.isArray(draft.holds)
      || draft.holds.length !== section.chords.length || !draft.holds.every((hold: unknown) => typeof hold === "number")
      || !compileChordHolds(draft.meter ?? value.defaultMeter, draft.holds, mergeableChords(section.chords))) return null;
    timings.push({ meter: draft.meter, holds: draft.holds });
  }
  return { defaultMeter: value.defaultMeter, sections: timings };
}

export function readSongTiming(chart: ReturnType<typeof chordSequence>, value: unknown) {
  return value && typeof value === "object" && "chartKey" in value && value.chartKey === timingChartKey(chart)
    ? validateSongTiming(chart, value) : null;
}

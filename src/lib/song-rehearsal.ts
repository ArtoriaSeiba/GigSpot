import { chroma, distance, transpose, simplify, enharmonic, fromMidi, pitchClass } from "@tonaljs/note";

export const CHART_LIMIT = 16000;
export const NOTES_LIMIT = 4000;
export const AUDIO_LIMIT = 20 * 1024 * 1024;
export const MIN_BPM = 20;
export const MAX_BPM = 400;

export type SongRehearsal = {
  title: string;
  key: string | null;
  tempo: number | null;
  originalKey?: string | null;
  originalTempo?: number | null;
  chartKey?: string | null;
  chordChart?: string | null;
  rehearsalNotes?: string | null;
  practiceTiming?: unknown;
  tuning?: string | null;
  capo?: number | null;
  recordingAlbum?: string | null;
  recordingYear?: number | null;
  recordingDuration?: number | null;
};

export type RecordingMatch = {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  originalKey: string;
  originalTempo: number | null;
  source: "itunes" | "getsongbpm";
  duration: number | null;
};

export function formatRecordingDuration(seconds?: number | null) {
  return seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
}

export type AudioDraft = {
  key: string;
  bpm: number | null;
  chart: string;
  chartUnavailable?: boolean;
};

export function bpmValue(value: unknown) {
  const number = typeof value === "number" || typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number >= MIN_BPM && number <= MAX_BPM ? Math.round(number) : null;
}

function asciiAccidentals(value: string) {
  return value.replaceAll("♭", "b").replaceAll("♯", "#");
}

export function parseSongKey(value?: string | null) {
  const match = asciiAccidentals(value?.trim() ?? "").match(/^([A-Ga-g])([#b]{0,2})\s*(minor|min|major|maj|m|M)?$/i);
  if (!match) return null;
  const [, letter, accidental, quality] = match;
  const root = letter.toUpperCase() + accidental.toLowerCase();
  const minor = quality !== "M" && /^(m|min|minor)$/i.test(quality ?? "");
  return { root, minor, name: root + (minor ? "m" : "") };
}

const chordPattern = /^([A-G][#b]{0,2})((?:(?:maj|min|dim|aug|sus|add|omit|alt|no|m|M|[#b()+°øΔ−+\-\d,])|\/(?![A-G]))*)(?:\/([A-G][#b]{0,2}))?$/;

export function chordParts(value: string) {
  return asciiAccidentals(value).match(chordPattern);
}

export function shiftSongKey(key: string | null | undefined, semitones: number) {
  const parsed = parseSongKey(key);
  if (!parsed || !Number.isInteger(semitones) || Math.abs(semitones) > 24) return "";
  if (semitones % 12 === 0) return parsed.name;
  return pitchClass(fromMidi(60 + chroma(parsed.root) + semitones)) + (parsed.minor ? "m" : "");
}

export function playingKey(song: SongRehearsal) {
  if (song.key?.trim()) return { label: "Band Key", value: song.key };
  const soundingKey = song.chordChart?.trim() && shiftSongKey(song.chartKey, song.capo ?? 0);
  if (soundingKey) return { label: "Playing Key", value: soundingKey };
  return song.originalKey?.trim() ? { label: "Original Key", value: song.originalKey } : null;
}

export function chartForPlaying(song: SongRehearsal, preserveDirectives = false) {
  const capo = song.capo ?? 0;
  const key = playingKey(song);
  const requestedShapeKey = capo > 0 ? shiftSongKey(key?.value, -capo) : key?.value;
  const preview = song.chordChart ? chartPreview(song.chordChart, song.chartKey, requestedShapeKey, preserveDirectives) : null;
  return {
    key, capo, preview,
    writtenKey: preview?.status === "ready" ? requestedShapeKey : song.chartKey,
    chartSoundingKey: shiftSongKey(song.chartKey, capo),
  };
}

const sectionHeadings: Record<string, string> = {
  soc: "Chorus", start_of_chorus: "Chorus",
  sov: "Verse", start_of_verse: "Verse",
  sob: "Bridge", start_of_bridge: "Bridge",
  c: "", comment: "", ci: "", comment_italic: "", cb: "", comment_box: "",
};
const directivePattern = /^\s*\{([^}:]+)(?::\s*(.*?))?\}\s*$/;
const chordLinePattern = /^([^:]+:\s+)(.*)$/;
const chartSpacer = /^(?:%|\/|x\d+|-+)$/i;
const noChord = /^(?:N|N\.?C\.?)$/i;
const sectionLabel = /^(?:intro|verse|chorus|pre[- ]?chorus|bridge|interlude|instrumental|solo|outro|refrain)\b/i;

function readPlainChordLine(line: string) {
  const heading = line.match(chordLinePattern);
  const tokens = (heading?.[2] ?? line).split(/([\s|:]+)/);
  const symbols = tokens.filter((token) => token && !/^[\s|:]+$/.test(token));
  return symbols.some((symbol) => chordParts(symbol) || noChord.test(symbol))
    && symbols.every((symbol) => chordParts(symbol) || noChord.test(symbol) || chartSpacer.test(symbol))
    ? { heading: heading?.[1], tokens, symbols } : null;
}

export function chordSequence(chart: string) {
  const chords: { symbol: string; section: number }[] = [];
  const sections: { label: string; start: number }[] = [];
  const rows: { section: number; text?: string; parts?: ({ text: string } | { chord: number })[] }[] = [];
  let label = "Song";
  let newSection = true;
  function startSection(name: string) {
    label = name;
    newSection = true;
  }
  for (const line of chart.split(/\r?\n/)) {
    const directive = line.match(directivePattern);
    if (directive) {
      const name = directive[1].toLowerCase();
      if (Object.hasOwn(sectionHeadings, name) && (directive[2] || sectionHeadings[name])) {
        startSection(directive[2] || sectionHeadings[name]);
      } else if (/^(?:eoc|eov|eob|end_of_chorus|end_of_verse|end_of_bridge)$/.test(name)) {
        startSection("Song");
      }
      continue;
    }
    if (/^\s*#\s/.test(line)) continue;
    const bracketed = Array.from(line.matchAll(/\[([^\]]+)\]/g));
    const plain = bracketed.length ? null : readPlainChordLine(line);
    const heading = plain?.heading ?? (bracketed.length && sectionLabel.test(line.trim()) && line.match(chordLinePattern)?.[1]);
    if (heading) startSection(heading.trim().slice(0, -1));
    const parts: ({ text: string } | { symbol: string })[] = [];
    if (plain) {
      for (const token of plain.tokens) {
        if (chordParts(token) || noChord.test(token)) parts.push({ symbol: token });
        else if (!/^x\d+$/i.test(token)) parts.push({ text: token });
      }
    } else {
      let cursor = 0;
      for (const match of bracketed) {
        const symbol = match[1].trim();
        const prefix = line.slice(cursor, match.index);
        if (sectionLabel.test(symbol) && !prefix.trim() && !parts.length) startSection(symbol);
        else {
          if (prefix) parts.push({ text: prefix });
          parts.push(chordParts(symbol) || noChord.test(symbol) ? { symbol } : { text: match[0] });
        }
        cursor = match.index + match[0].length;
      }
      const suffix = line.slice(cursor).replace(/(?:^|\s)x(?:[2-9]|1[0-6])\s*$/i, "");
      if (suffix) parts.push({ text: suffix });
    }
    const count = (plain ? line : line.slice(line.lastIndexOf("]") + 1)).match(/(?:^|\s)x([2-9]|1[0-6])\s*$/i);
    if (parts.some((part) => "symbol" in part)) {
      if (newSection) {
        sections.push({ label, start: chords.length });
        newSection = false;
      }
      const section = sections.length - 1;
      for (let pass = 0; pass < (count ? Number(count[1]) : 1); pass++) {
        rows.push({ section, parts: parts.map((part) => {
          if ("text" in part) return part;
          const chord = chords.length;
          chords.push({ symbol: noChord.test(part.symbol) ? "N.C." : part.symbol, section });
          return { chord };
        }) });
      }
    } else if (!newSection && line.trim()) {
      rows.push({ section: sections.length - 1, text: parts.map((part) => "text" in part ? part.text : "").join("") });
    }
  }
  // An all-rest chart doesn't give the musician any chords to rehearse.
  return chords.some(({ symbol }) => symbol !== "N.C.") ? { chords, sections, rows } : { chords: [], sections: [], rows: [] };
}

export function rehearsalNeighbor(index: number, offset: number, count: number, loop?: { start: number; end: number }) {
  const next = index + offset;
  if (loop) return next > loop.end ? loop.start : next < loop.start ? loop.end : next;
  return next >= 0 && next < count ? next : undefined;
}

export function chartPreview(chart: string, chartKey?: string | null, bandKey?: string | null, preserveDirectives = false) {
  const source = parseSongKey(chartKey);
  const target = parseSongKey(bandKey);
  const status = !source ? "source" : !target ? "target" : source.minor !== target.minor ? "mode" : "ready";
  const interval = source && target && status === "ready" ? distance(source.root, target.root) : "";
  const preferFlats = Boolean(target && (/b/.test(target.root) || (target.minor ? ["D", "G", "C", "F"].includes(target.root) : target.root === "F")));

  function shiftNote(note: string) {
    const shifted = transpose(note, interval);
    if (chroma(shifted) === chroma(target!.root)) return target!.root;
    const simple = simplify(shifted);
    if (preferFlats && simple.includes("#")) return enharmonic(simple);
    if (target!.root.includes("#") && simple.includes("b")) return enharmonic(simple);
    return simple;
  }

  function shiftChord(chord: string) {
    if (!interval || interval === "1P") return chord;
    const parts = chordParts(chord);
    if (!parts) return chord;
    const [, root, suffix, bass] = parts;
    return shiftNote(root) + suffix + (bass ? "/" + shiftNote(bass) : "");
  }

  const lines = chart.split(/\r?\n/).flatMap((line) => {
    const directive = line.match(directivePattern);
    if (directive) {
      if (preserveDirectives) return [line];
      const [, name, label] = directive;
      return Object.hasOwn(sectionHeadings, name.toLowerCase()) ? [label || sectionHeadings[name.toLowerCase()]] : [];
    }
    if (/^\s*#\s/.test(line)) return [];
    if (/\[[^\]]+\]/.test(line)) {
      return [line.replace(/\[([^\]]+)\]/g, (_, symbol: string) => chordParts(symbol) ? `[${shiftChord(symbol)}]` : `[${symbol}]`)];
    }
    const plain = readPlainChordLine(line);
    if (plain) return [(plain.heading ?? "") + plain.tokens.map(shiftChord).join("")];
    return [line];
  });
  return { status, text: lines.join("\n").trim() };
}

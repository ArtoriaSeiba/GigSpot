"use client";

import { useState } from "react";
import { ChevronRight, ListMusic, Music2, Search, X } from "lucide-react";
import styles from "./ar-practice.module.css";
import { CHORDS, chordVariations, normalizePracticeChord, type ChordInfo } from "@/lib/practice-chords";
import { matchesSongSearch } from "@/lib/workspace-requests";
import type { RehearsalSong } from "./rehearsal-camera";

type Shape = { symbol: string; variation: string };
const quickChords = ["Am", "C", "G", "Em", "D", "F"];

export function PracticeLibraryOverview({ current, queueLength, disabled, onPractice, onExpand }: {
  current?: string;
  queueLength: number;
  disabled: boolean;
  onPractice: (shape: Shape) => void;
  onExpand: () => void;
}) {
  return (
    <section className={`workspace-panel ${styles.module}`} aria-label="Chord Library Overview">
      <p className={styles.kicker}>Quick Shapes</p>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2>Chord Library</h2>
        {queueLength > 0 && <span className="text-xs tabular-nums text-brand-200">{queueLength} In Queue</span>}
      </div>
      <div className={styles.quickShapes} role="group" aria-label="Quick Chords">
        {quickChords.map((symbol) => (
          <button key={symbol} type="button" aria-label={`Practice ${symbol}`} aria-pressed={current === symbol}
            className="workspace-secondary min-h-11 justify-center px-2 py-1.5 aria-pressed:border-brand-300/60 aria-pressed:bg-brand-400/20"
            disabled={disabled} onClick={() => onPractice({ symbol, variation: "default" })}>{symbol}</button>
        ))}
      </div>
      <button type="button" aria-haspopup="dialog" disabled={disabled} onClick={onExpand}
        className="workspace-secondary w-full justify-between px-3">
        View All {Object.keys(CHORDS).length} Chords <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
      </button>
    </section>
  );
}

export function ShapeDiagram({ shape, large = false }: { shape: ChordInfo; large?: boolean }) {
  const pressed = shape.frets.filter((fret): fret is number => typeof fret === "number" && fret > 0);
  const firstFret = pressed.length ? Math.min(...pressed) : 1;
  const lastFret = Math.max(4, ...pressed);
  const start = firstFret <= 2 && lastFret <= 4 ? 1 : firstFret;
  const rows = Math.max(4, lastFret - start + 1);
  const rowHeight = 80 / rows;
  return (
    <svg viewBox="0 0 180 124" role="img"
      aria-label={`Guitar fingering, low E to high E. Frets ${shape.frets.join(", ")}. ${shape.description}`}
      className={large ? styles.libraryDiagram : "mx-auto w-full max-w-52 rounded-xl border border-white/10 bg-black/20"}>
      {Array.from({ length: rows + 1 }, (_, row) => <line key={row} x1={32} x2={152} y1={23 + row * rowHeight} y2={23 + row * rowHeight} stroke="#786958" strokeWidth={row === 0 && start === 1 ? 3 : 1} />)}
      {shape.frets.map((fret, string) => {
        const x = 32 + string * 24;
        const y = 23 + (Number(fret) - start + 0.5) * rowHeight;
        return <g key={string}>
          <line x1={x} x2={x} y1={23} y2={103} stroke="#786958" />
          <text x={x} y={118} textAnchor="middle" fill="#c7af95" fontSize={10}>{["E", "A", "D", "G", "B", "e"][string]}</text>
          {fret === "X" || fret === 0
            ? <text x={x} y={16} textAnchor="middle" fill="#f0d9b4" fontSize={12}>{fret === "X" ? "×" : "○"}</text>
            : <><circle cx={x} cy={y} r={8} fill="#f3b65b" /><text x={x} y={y + 3} textAnchor="middle" fill="#241911" fontSize={9} fontWeight="bold">{shape.fingers[string]}</text></>}
        </g>;
      })}
      {start > 1 && <text x={19} y={36} fill="#f0d9b4" fontSize={10}>{start}</text>}
    </svg>
  );
}

export function PracticeLibrary({ initialShape, queue, onQueueChange, onPractice, onRunQueue }: {
  initialShape: Shape;
  queue: Shape[];
  onQueueChange: (queue: Shape[]) => void;
  onPractice: (shape: Shape) => void;
  onRunQueue: () => void;
}) {
  const [query, setQuery] = useState("");
  const [symbol, setSymbol] = useState(initialShape.symbol);
  const [variation, setVariation] = useState(initialShape.variation);
  const shapes = chordVariations(symbol);
  const selected = shapes.find(({ id }) => id === variation) ?? shapes[0];
  const text = query.trim().toLowerCase();
  const normalized = normalizePracticeChord(query);
  const exact = normalized && chordVariations(normalized).length ? normalized : "";
  const filtered = [...new Set([...(exact ? [exact] : []), ...Object.keys(CHORDS).filter((name) =>
    name.toLowerCase().includes(text) || CHORDS[name].name.toLowerCase().includes(text)
  )])];
  return (
    <div className={styles.libraryLayout}>
      <section className={styles.libraryPanel} aria-label="Browse chords">
        <div className={styles.libraryHeading}>
          <h3>Browse chords</h3>
          <span role="status">{filtered.length} {filtered.length === 1 ? "chord" : "chords"}{text ? " found" : " available"}</span>
        </div>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
          <input type="search" aria-label="Search chords" className="workspace-input pl-9!" placeholder="Search chords" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {filtered.length ? <div className={styles.libraryButtons} role="group" aria-label="Chord results">
          {filtered.map((name) => (
            <button type="button" key={name} className="workspace-secondary px-2 aria-pressed:border-brand-300/70 aria-pressed:bg-brand-400/15"
              aria-pressed={name === symbol} onClick={() => { setSymbol(name); setVariation("default"); }}>{name}</button>
          ))}
        </div> : <p className="rounded-lg border border-dashed border-white/10 p-3 text-sm text-zinc-400">No matching chords. Try a different spelling or chord name.</p>}
      </section>

      <section className={`${styles.libraryPanel} ${styles.libraryPreview}`} aria-label="Chord preview">
        <div className="min-w-0">
          <p className={styles.kicker}>Selected shape</p>
          <h3 className="mt-1 break-words text-xl font-bold">{symbol}</h3>
        </div>
        {selected && <ShapeDiagram shape={selected.shape} large />}
        {shapes.length > 1 && <label className="grid min-w-0 gap-1 text-sm">Variation
          <select className="workspace-input min-w-0" value={selected?.id} onChange={(event) => setVariation(event.target.value)}>
            {shapes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>}
        {!selected && <p className="text-sm text-zinc-400">Choose a chord to see its fingering.</p>}
        <div className={styles.libraryActions}>
          <button type="button" className="workspace-primary w-full! min-w-0" disabled={!selected} onClick={() => selected && onPractice({ symbol, variation: selected.id })}>Practice {symbol}</button>
          <button type="button" className="workspace-secondary min-w-0" disabled={!selected || queue.length >= 32} onClick={() => selected && onQueueChange([...queue, { symbol, variation: selected.id }])}>Add to queue</button>
        </div>
      </section>

      <section className={styles.queuePanel} aria-label="Practice queue">
        <div className={styles.queueHeader}>
          <div className="min-w-0">
            <div className={styles.libraryHeading}>
              <h3 className="flex items-center gap-2"><ListMusic aria-hidden="true" className="size-4 shrink-0 text-brand-300" /> Practice queue</h3>
              <span role="status">{queue.length} {queue.length === 1 ? "chord" : "chords"}</span>
            </div>
            {!queue.length && <p className="mt-1 text-sm text-zinc-400">Add chords to practice them in order.</p>}
          </div>
          {queue.length > 0 && <button type="button" className="workspace-primary" onClick={onRunQueue}>Practice queue</button>}
        </div>
        {queue.length > 0 && <ol className={styles.queueItems}>
          {queue.map((entry, index) => (
            <li key={index} className="flex min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-black/10 pl-3 pr-1">
              <span className="font-mono text-xs tabular-nums text-brand-300">{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0 flex-1 break-words text-sm font-semibold">{entry.symbol}
                <small className="block font-normal text-zinc-400">{chordVariations(entry.symbol).find(({ id }) => id === entry.variation)?.label}</small>
              </span>
              <button type="button" className="workspace-icon-button shrink-0" aria-label={`Remove ${entry.symbol} from queue, position ${index + 1}`}
                onClick={() => onQueueChange(queue.filter((_, position) => position !== index))}><X aria-hidden="true" className="size-4" /></button>
            </li>
          ))}
        </ol>}
      </section>
    </div>
  );
}

export function PracticeSongPicker({ songs, error, onRetry, onSelect }: {
  songs: RehearsalSong[] | null;
  error: boolean;
  onRetry: () => void;
  onSelect: (song: RehearsalSong) => void;
}) {
  const [query, setQuery] = useState("");
  const results = songs?.filter((song) => matchesSongSearch(song, query));
  return <div className="space-y-3">
    <input type="search" aria-label="Search songs" className="workspace-input" placeholder="Title or artist" value={query} onChange={(event) => setQuery(event.target.value)} />
    {!songs && <p role="status" className="text-sm text-zinc-300">{error ? "Could not load the repertoire." : "Loading Repertoire…"}</p>}
    {error && <button type="button" className="workspace-secondary" onClick={onRetry}>Try again</button>}
    {results?.length === 0 && <p className="text-sm text-zinc-400">No matching songs.</p>}
    <ul className="max-h-[50dvh] divide-y divide-white/10 overflow-auto ar-song-picker-list">
      {results?.map((song) => <li key={song.id}>
        <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-2 text-left hover:bg-brand-400/10 ar-song-picker-row" onClick={() => onSelect(song)}>
          <span className="ar-song-picker-icon hidden" aria-hidden="true"><Music2 className="size-4" /></span><span className="ar-song-picker-info"><strong className="block">{song.title}</strong><small className="text-zinc-400">{song.artist}</small></span>
          {song.chordChart?.trim() ? <small className="ar-song-picker-status ar-song-picker-ready hidden">Chart ready</small> : <small className="text-zinc-400 ar-song-picker-status">No Chart</small>}
        </button>
      </li>)}
    </ul>
  </div>;
}

"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import styles from "./ar-practice.module.css";
import { CHORDS, chordVariations, type ChordInfo } from "@/lib/practice-chords";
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

export function ShapeDiagram({ shape }: { shape: ChordInfo }) {
  const firstFret = Math.max(1, Math.min(...shape.frets.filter((fret): fret is number => typeof fret === "number" && fret > 0)));
  const start = firstFret <= 2 ? 1 : firstFret;
  return (
    <svg viewBox="0 0 180 124" role="img"
      aria-label={`Guitar fingering, low E to high E. Frets ${shape.frets.join(", ")}. ${shape.description}`}
      className="mx-auto w-full max-w-52 rounded-xl border border-white/10 bg-black/20">
      {[0, 1, 2, 3, 4].map((row) => <line key={row} x1={32} x2={152} y1={23 + row * 20} y2={23 + row * 20} stroke="#786958" strokeWidth={row === 0 && start === 1 ? 3 : 1} />)}
      {shape.frets.map((fret, string) => {
        const x = 32 + string * 24;
        const y = 33 + (Number(fret) - start) * 20;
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
  const filtered = Object.entries(CHORDS).filter(([symbol, shape]) => `${symbol} ${shape.name}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-3">
        <input type="search" aria-label="Search Chords" className="workspace-input" placeholder="Search chords" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className={styles.libraryButtons}>
          {filtered.map(([name]) => <button type="button" key={name} className="workspace-secondary px-3 aria-pressed:border-brand-300/70" aria-pressed={name === symbol} onClick={() => { setSymbol(name); setVariation("default"); }}>{name}</button>)}
          {!filtered.length && <p className="text-sm text-zinc-400">No matching shapes.</p>}
        </div>
        {shapes.length > 1 && <label className="grid gap-1 text-sm">Variation
          <select className="workspace-input" value={variation} onChange={(event) => setVariation(event.target.value)}>
            {shapes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>}
        <ShapeDiagram shape={selected.shape} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="workspace-primary" onClick={() => onPractice({ symbol, variation })}>Practice {symbol}</button>
          <button type="button" className="workspace-secondary" disabled={queue.length >= 32} onClick={() => onQueueChange([...queue, { symbol, variation }])}>Add To Queue</button>
        </div>
      </div>
      <div className={styles.queuePanel}>
        <h3 className="font-semibold">Practice Queue</h3>
        {queue.length ? <ol className="max-h-64 space-y-1 overflow-auto">
          {queue.map((entry, index) => (
            <li key={index} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 px-2 py-1">
              <span>{index + 1}. {entry.symbol} <small className="text-zinc-400">{chordVariations(entry.symbol).find(({ id }) => id === entry.variation)?.label}</small></span>
              <button type="button" className="workspace-icon-button" aria-label={`Remove Queue Chord ${index + 1}`} onClick={() => onQueueChange(queue.filter((_, position) => position !== index))}>×</button>
            </li>
          ))}
        </ol> : <p className="text-sm text-zinc-400">Add chords in the order you want to practice them.</p>}
        <button type="button" className="workspace-primary" disabled={!queue.length} onClick={onRunQueue}>Practice Queue</button>
      </div>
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
    <input type="search" aria-label="Find A Song" className="workspace-input" placeholder="Title or artist" value={query} onChange={(event) => setQuery(event.target.value)} />
    {!songs && <p role="status" className="text-sm text-zinc-300">{error ? "Could not load the repertoire." : "Loading Repertoire…"}</p>}
    {error && <button type="button" className="workspace-secondary" onClick={onRetry}>Try Again</button>}
    {results?.length === 0 && <p className="text-sm text-zinc-400">No matching songs.</p>}
    <ul className="max-h-[50dvh] divide-y divide-white/10 overflow-auto">
      {results?.map((song) => <li key={song.id}>
        <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-2 text-left hover:bg-brand-400/10" onClick={() => onSelect(song)}>
          <span><strong className="block">{song.title}</strong><small className="text-zinc-400">{song.artist}</small></span>
          {!song.chordChart?.trim() && <small className="text-zinc-400">No Chart</small>}
        </button>
      </li>)}
    </ul>
  </div>;
}

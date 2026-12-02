"use client";

import { useState } from "react";
import { compileBarTiming, compileChordHolds, practiceMeters, type BarTiming, type ChordStart, type PracticeMeter } from "@/lib/practice-bar-timing";

type Section = { label: string; start: number; chords: { symbol: string }[] };

export function BarTimingEditor({ sections, selected, saved, onSave }: {
  sections: Section[];
  selected: number;
  saved: Record<number, BarTiming>;
  onSave: (index: number, timing: BarTiming) => void;
}) {
  const [index, setIndex] = useState(selected);
  return <div className="space-y-4">
    <label className="grid gap-1 text-sm font-medium">Section
      <select className="workspace-input" value={index} onChange={(event) => setIndex(Number(event.target.value))}>
        {sections.map(({ label, start }, i) => <option key={start} value={i}>{label} · Chord {start + 1}</option>)}
      </select>
    </label>
    <SectionTiming key={index} section={sections[index]} saved={saved[index]} onSave={(timing) => onSave(index, timing)} />
  </div>;
}

function SectionTiming({ section, saved, onSave }: { section: Section; saved?: BarTiming; onSave: (timing: BarTiming) => void }) {
  const [meter, setMeter] = useState<PracticeMeter>(saved?.meter ?? "4/4");
  const beats = practiceMeters[meter];
  const [advanced, setAdvanced] = useState(false);
  const [fillBars, setFillBars] = useState(1);
  const [holds, setHolds] = useState(() => section.chords.map((_, i) =>
    saved?.starts[i] === undefined ? beats : (saved.starts[i + 1] ?? saved.length) - saved.starts[i]));
  const mergeable = section.chords.map(({ symbol }, i) => i > 0 && symbol === section.chords[i - 1].symbol);
  const [bars, setBars] = useState(0);
  const [extraBeats, setExtraBeats] = useState(0);
  const [positions, setPositions] = useState<ChordStart[]>([]);
  const timing = advanced ? compileBarTiming(meter, bars, positions, extraBeats, mergeable) : compileChordHolds(meter, holds, mergeable);
  function switchEditor() {
    if (!timing) return;
    if (advanced) setHolds(timing.starts.map((start, i) => (timing.starts[i + 1] ?? timing.length) - start));
    else {
      setBars(Math.floor(timing.length / beats));
      setExtraBeats(timing.length % beats);
      setPositions(timing.starts.map((start) => ({ bar: Math.floor(start / beats) + 1, beat: start % beats + 1 })));
    }
    setAdvanced(!advanced);
  }
  function setHold(index: number, value: number) {
    setHolds((current) => current.map((hold, i) => i === index ? value : hold));
  }
  function update(index: number, value: Partial<ChordStart>) {
    setPositions((current) => current.map((position, i) => i === index ? { ...position, ...value } : position));
  }
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
      <label className="grid gap-1 text-sm font-medium">Time Signature
        <select className="workspace-input min-w-0" value={meter} onChange={(event) => {
          const next = event.target.value as PracticeMeter;
          if (!advanced) setHolds((current) => current.map((hold) => Math.floor(hold / beats) * practiceMeters[next] + hold % beats));
          setMeter(next);
        }}>
          {Object.keys(practiceMeters).map((meter) => <option key={meter}>{meter}</option>)}
        </select>
      </label>
      {advanced && <label className="grid gap-1 text-sm font-medium">Full Bars In Section
        <input className="workspace-input min-w-0" type="number" min={0} max={65536} value={Number.isNaN(bars) ? "" : bars} onChange={(event) => setBars(event.target.valueAsNumber)} />
      </label>}
    </div>
    <div className="flex flex-wrap items-end gap-2">
      {advanced ? <label className="grid gap-1 text-xs">Extra Beats After Full Bars
        <input type="number" min={0} max={beats - 0.5} step={0.5} className="workspace-input w-24" value={Number.isNaN(extraBeats) ? "" : extraBeats} onChange={(event) => setExtraBeats(event.target.valueAsNumber)} />
      </label> : <>
        <label className="grid gap-1 text-xs">Bars Per Chord
          <input type="number" min={1} max={65536} className="workspace-input w-24" value={fillBars || ""} onChange={(event) => setFillBars(event.target.valueAsNumber)} />
        </label>
        <button type="button" className="workspace-secondary" disabled={!Number.isInteger(fillBars) || fillBars < 1 || fillBars * holds.length > 65536}
          onClick={() => setHolds(holds.map(() => fillBars * beats))}>Set All Chords To</button>
      </>}
      <button type="button" className="workspace-secondary" disabled={!timing} onClick={switchEditor}>{advanced ? "Hold For" : "Advanced Starts"}</button>
    </div>
    {timing && <p className="text-sm text-violet-200">Section Length · {Math.floor(timing.length / beats)} bars{timing.length % beats > 0 && ` + ${timing.length % beats} beats`}</p>}
    <div className="max-h-64 space-y-1 overflow-y-auto">
      {section.chords.map(({ symbol }, index) => {
        const id = section.start + index + 1;
        if (!advanced) {
          const hold = holds[index];
          const start = timing?.starts[index];
          const merged = hold === 0 && mergeable[index];
          return <div key={id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,5rem)_minmax(0,5rem)] items-center gap-2 rounded-lg border border-white/10 p-2 text-sm">
            <div className="min-w-0">
              <p className="break-words font-medium">{id}. {symbol}</p>
              {!merged && start !== undefined && <p className="text-xs text-zinc-300">Bar {Math.floor(start / beats) + 1} · Beat {start % beats + 1}</p>}
              {mergeable[index] && <button type="button" className="mt-1 text-xs text-violet-200 hover:underline" onClick={() => {
                if (merged) { setHold(index, beats); return; }
                setHolds((current) => {
                  const next = [...current];
                  let previous = index - 1;
                  while (previous > 0 && next[previous] === 0) previous--;
                  next[previous] += hold;
                  next[index] = 0;
                  return next;
                });
              }}>{merged ? "Restore Chord" : "Merge With Previous"}</button>}
            </div>
            {merged ? <p className="col-span-2 text-xs text-zinc-400">Held With Previous</p> : <>
              <label className="grid min-w-0 gap-1 text-xs">Hold Bars
                <input aria-label={`Hold Bars For Chord ${id}`} type="number" min={0} max={65536} className="workspace-input min-w-0 px-2" value={Math.floor(hold / beats)}
                    onChange={(event) => {
                      const bars = Number(event.target.value);
                      if (Number.isInteger(bars) && bars >= 0) setHold(index, Math.max(0.5, bars * beats + hold % beats));
                    }} />
              </label>
              <label className="grid min-w-0 gap-1 text-xs">Extra Beats
                <select aria-label={`Extra Beats For Chord ${id}`} className="workspace-input min-w-0 px-2" value={hold % beats}
                  onChange={(event) => setHold(index, Math.floor(hold / beats) * beats + Number(event.target.value))}>
                  {Array.from({ length: beats * 2 }, (_, tick) => <option key={tick} value={tick / 2} disabled={tick === 0 && hold < beats}>{tick / 2}</option>)}
                </select>
              </label>
            </>}
          </div>;
        }
        return <div key={id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,5rem)_minmax(0,5rem)] items-center gap-2 rounded-lg border border-white/10 p-2 text-sm">
          <span className="break-words font-medium">{id}. {symbol}</span>
          <label className="grid min-w-0 gap-1 text-xs">Bar
            <input aria-label={`Bar For Chord ${id}`} type="number" min={1} className="workspace-input min-w-0 px-2"
              disabled={index === 0} value={positions[index].bar || ""} onChange={(event) => update(index, { bar: event.target.valueAsNumber })} />
          </label>
          <label className="grid min-w-0 gap-1 text-xs">Beat
            <select aria-label={`Beat For Chord ${id}`} className="workspace-input min-w-0 px-2" value={positions[index].beat}
              disabled={index === 0} onChange={(event) => update(index, { beat: Number(event.target.value) })}>
              {positions[index].beat >= beats + 1 && <option value={positions[index].beat}>Pick</option>}
              {Array.from({ length: beats * 2 }, (_, i) => <option key={i}>{i / 2 + 1}</option>)}
            </select>
          </label>
        </div>;
      })}
    </div>
    {!timing && <p role="status" className="text-xs text-amber-200">{advanced ? "Set the chord starts in order within the section." : "Give each chord a positive duration or merge a repeated chord."}</p>}
    <button type="button" className="workspace-primary disabled:opacity-50" disabled={!timing} onClick={() => timing && onSave(timing)}>Use Bar Timing</button>
  </div>;
}

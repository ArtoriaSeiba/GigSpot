"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { chordSequence } from "@/lib/song-rehearsal";

export const PracticeChart = memo(function PracticeChart({ chart, current, onSelect, fill = false }: {
  chart: ReturnType<typeof chordSequence>;
  current: number;
  onSelect: (index: number) => void;
  fill?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const rows = useMemo(() => {
    const grouped = chart.sections.map(() => [] as typeof chart.rows);
    for (const row of chart.rows) grouped[row.section].push(row);
    return grouped;
  }, [chart]);
  useEffect(() => {
    if (!panel.current || !target.current) return;
    const bounds = panel.current.getBoundingClientRect();
    const chord = target.current.getBoundingClientRect();
    if (chord.top < bounds.top + 8 || chord.bottom > bounds.bottom - 8) {
      panel.current.scrollTop += chord.top - bounds.top - bounds.height / 3;
    }
  }, [chart, current]);

  return (
    <div ref={panel} className={`space-y-3 overflow-auto overscroll-contain pr-1 ${fill ? "min-h-16 flex-1 [contain:size]" : "max-h-[min(54dvh,30rem)]"}`} aria-label="Playable Chord Chart">
      {chart.sections.map(({ label, start }, section) => (
        <section key={start} aria-label={label} className="space-y-1">
          <h3 className="text-xs font-semibold text-zinc-400">{label}</h3>
          {rows[section].map((row, index) => (
            <div key={index} className="whitespace-pre-wrap wrap-break-word text-sm text-zinc-300">
              {row.text}
              {row.parts?.map((part, position) => "text" in part ? part.text : (
                <button key={position} type="button" ref={part.chord === current ? target : null}
                  aria-current={part.chord === current ? "step" : undefined}
                  aria-label={`Jump To Chord ${part.chord + 1}: ${chart.chords[part.chord].symbol}`}
                  className="m-0.5 inline-flex min-h-9 items-center rounded-md border border-violet-400/20 bg-violet-400/10 px-2 font-semibold text-violet-100 hover:bg-violet-400/25 aria-current:border-violet-200 aria-current:bg-violet-300 aria-current:text-[#191225]"
                  onClick={() => onSelect(part.chord)}>{chart.chords[part.chord].symbol}</button>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
});

"use client";

import { useEffect, useState } from "react";
import { AudioLines, Check, Guitar, Maximize2, Mic, Music2, Square } from "lucide-react";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import { useTuner } from "@/components/use-tuner";
import { MIN_TUNER_LEVEL, centsFromNote, nearestNote, noteFrequency, noteName } from "@/lib/tuner-pitch";
import { tunerInstruments } from "@/lib/tuner-presets";

const referencePitches = [432, 438, 439, 440, 441, 442, 443, 444];
const meterTicks = Array.from({ length: 21 }, (_, index) => index - 10);

function PitchMeter({ cents, tuned, compact }: { cents: number | null; tuned: boolean; compact: boolean }) {
  return (
    <div aria-hidden="true">
      <div className={`relative flex items-end justify-between rounded-t-lg border border-white/10 bg-black/20 px-3 pb-2 ${compact ? "h-7" : "h-10 sm:h-12"}`}>
        <div className="relative flex h-full w-full items-end justify-between">
          <span className="absolute inset-y-0 left-[45%] w-[10%] rounded-b bg-emerald-400/15" />
          {meterTicks.map((tick) => (
            <span key={tick} className={`w-px ${tick === 0 ? "h-3/4 bg-emerald-300/80" : tick % 5 === 0 ? "h-1/2 bg-brand-200/45" : "h-1/4 bg-brand-200/20"}`} />
          ))}
          {cents !== null && (
            <span
              className={`absolute inset-y-0 w-1 -translate-x-1/2 rounded-full transition-[left,background-color] duration-500 ease-out motion-reduce:transition-none ${tuned ? "bg-emerald-300 shadow-[0_0_14px_#6ee7b7]" : "bg-brand-100 shadow-[0_0_14px_#f3b65b]"}`}
              style={{ left: `${50 + Math.max(-50, Math.min(50, cents))}%` }}
            />
          )}
        </div>
      </div>
      <div className="mb-3 grid grid-cols-3 rounded-b-lg border border-t-0 border-white/10 bg-black/20 px-3 py-1.5 font-mono text-[10px] tabular-nums text-zinc-400">
        <span>FLAT / &minus;50</span><span className="text-center">0</span><span className="text-right">+50 / SHARP</span>
      </div>
    </div>
  );
}

export function RehearsalTuner({ compact = false, cameraActive = false, onOpen }: { compact?: boolean; cameraActive?: boolean; onOpen?: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [full, setFull] = useState(false);
  const [instrumentIndex, setInstrumentIndex] = useState(0);
  const [presetIndex, setPresetIndex] = useState(0);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);
  const [reference, setReference] = useState(440);
  const [loaded, setLoaded] = useState(false);
  const tuningKey = [instrumentIndex, presetIndex, reference].join(":");
  const { state, start, stop } = useTuner(cameraActive ? 170 : 85, reference, tuningKey);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const saved = JSON.parse(localStorage.getItem("gigspot-tuner-v1") ?? "null");
        const instrument = tunerInstruments.findIndex(({ id }) => id === saved?.instrument);
        if (instrument >= 0) {
          setInstrumentIndex(instrument);
          setPresetIndex(Math.max(0, tunerInstruments[instrument].presets.findIndex(({ name }) => name === saved?.preset)));
        }
        if (referencePitches.includes(saved?.reference)) setReference(saved.reference);
      } catch {}
      setLoaded(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const instrument = tunerInstruments[instrumentIndex];
  const preset = instrument.presets[presetIndex];
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem("gigspot-tuner-v1", JSON.stringify({ instrument: instrument.id, preset: preset?.name, reference }));
    } catch {}
  }, [instrument.id, loaded, preset?.name, reference]);
  const notes = preset?.notes ?? [];
  const hz = state.status === "listening" ? state.hz : null;
  const midi = hz === null ? null : nearestNote(hz, reference);
  const autoTarget = hz === null ? undefined : notes.reduce<number | undefined>((best, note) => (
    best === undefined || Math.abs(centsFromNote(hz, note, reference)) < Math.abs(centsFromNote(hz, best, reference))
      ? note : best
  ), undefined);
  const autoMatch = hz !== null && autoTarget !== undefined && Math.abs(centsFromNote(hz, autoTarget, reference)) <= 150
    ? autoTarget : undefined;
  const guide = targetIndex !== null ? notes[targetIndex] : preset ? autoMatch : midi;
  const cents = hz !== null && guide != null ? centsFromNote(hz, guide, reference) : null;
  const held = state.status === "listening" && state.held;
  const confirmed = state.status === "listening" && state.tuningKey === tuningKey ? state.confirmed : [];
  const tuned = state.status === "listening" && state.tuningKey === tuningKey && guide != null && state.lockedNote === guide && cents !== null && Math.abs(cents) <= 8;
  const settling = !held && cents !== null && Math.abs(cents) <= 5 && !tuned;
  const tunedCount = notes.filter((note) => confirmed.includes(note)).length;
  const active = state.status === "starting" || state.status === "listening";
  const actionLabel = state.status === "starting" ? "Cancel" : active ? "Stop Tuner" : "Start Tuner";
  const status = tuned ? "Tuning confirmed" : held ? "Last Reading" : settling ? "Almost tuned" : cents === null
    ? hz !== null ? "Outside Preset" : state.status === "listening" ? "Pluck One String" : "Ready To Tune"
    : cents < 0 ? "Flat" : "Sharp";
  const hint = tuned ? "String tuned - move to the next string" : settling ? "Keep plucking the same string" : held ? "Pluck again to update" : cents !== null
    ? cents < 0 ? "Raise the pitch" : "Lower the pitch"
    : hz !== null ? "Choose a string or use Chromatic" : "Play one note at a time";

  function renderReadout(isCompact: boolean) {
    return (
      <div className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border ${tuned ? "border-emerald-400/35" : "border-brand-400/20"} ${isCompact ? "bg-[#1d191e] p-3" : "bg-linear-to-b from-[#302521] via-[#211c21] to-[#151418] px-3 pt-3 pb-2 shadow-[inset_0_1px_0_#f3b65b20] sm:px-6 sm:pt-4 sm:pb-5"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-semibold tracking-[.17em] text-brand-200 uppercase">Pitch Monitor</span>
          <p className={`inline-flex min-w-[9rem] justify-center items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${tuned ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-brand-300/20 bg-brand-300/10 text-brand-100"}`}>
            {tuned ? <Check className="size-4" aria-hidden="true" /> : <span className="size-1.5 shrink-0 rounded-full bg-brand-300" />}
            {status}
          </p>
        </div>
        <div className={`text-center ${isCompact ? "py-3" : "py-2.5 sm:py-6"}`}>
          <p className="text-xs font-medium text-zinc-300">Detected note</p>
          <p className={`mt-1 font-bold leading-none tracking-tight tabular-nums ${isCompact ? "text-4xl" : "text-5xl sm:text-7xl"} ${tuned ? "text-emerald-100" : "text-brand-50"}`}>
            {midi === null ? "\u2014" : noteName(midi)}
          </p>
          <p className="mt-2 font-mono text-xs tabular-nums text-zinc-300">{hz === null ? "No signal" : `${hz.toFixed(1)} Hz`}</p>
        </div>
        <PitchMeter cents={cents} tuned={tuned} compact={isCompact} />
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-white/10 pt-2 text-xs text-zinc-300">
          <p>{hint}</p>
          {cents !== null && <p className="min-w-[6ch] text-center font-mono font-semibold text-brand-100 tabular-nums">{`${cents > 0 ? "+" : ""}${cents} cents`}</p>}
          {(preset || guide != null) && (
            <p className="font-mono tabular-nums">
              Target: <span className="font-semibold text-brand-100">{guide == null ? "Auto" : noteName(guide)}</span>
              {guide != null && <span> / {noteFrequency(guide, reference).toFixed(1)} Hz</span>}
            </p>
          )}
        </div>
      </div>
    );
  }

  function renderMicrophone(isCompact: boolean) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" className={`workspace-primary justify-center ${isCompact ? "" : "w-full sm:min-w-40 sm:w-auto"}`} onClick={active ? stop : () => void start()}>
            {active ? <Square aria-hidden="true" className="size-4" /> : <Mic aria-hidden="true" className="size-4" />} {actionLabel}
          </button>
          {isCompact && <button type="button" className="workspace-secondary" onClick={() => setFull(true)}>
            <Maximize2 aria-hidden="true" className="size-4" /> Open Full Tuner
          </button>}
          <p role="status" className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <span className={`size-2 rounded-full ${state.status === "listening" ? "bg-emerald-300 shadow-[0_0_10px_#6ee7b7]" : "bg-zinc-500"}`} />
            {state.status === "starting" ? "Waiting for microphone permission…" : state.status === "listening" ? "Microphone On" : state.status === "error" ? "Microphone Unavailable" : "Microphone Off"}
          </p>
        </div>
        {state.status === "listening" && <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400"><span className="max-w-full truncate" title={state.device}>{state.device}</span><meter aria-label="Microphone input level" min={0} max={1} value={Math.min(1, state.level * 25)} className="h-2 w-24 accent-brand-300" /><span>{state.level < MIN_TUNER_LEVEL ? "Very quiet input" : "Input detected"}</span></div>}
        {state.status === "error" && <p role="alert" className="text-sm text-red-300">{state.message}</p>}
      </div>
    );
  }

  function renderFullTuner() {
    return (
      <div className="@container">
        <div className="grid min-w-0 items-stretch gap-3 @min-[48rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-4">
          <section className="workspace-panel flex min-w-0 flex-col gap-3 p-3! sm:gap-4 sm:p-4!" aria-label="Live Pitch">
            {renderReadout(false)}
            {renderMicrophone(false)}
            {preset && (
              <div className="space-y-2.5 border-t border-white/10 pt-3">
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h3 className="text-sm font-semibold">Target String</h3>
                  <p className="text-xs text-zinc-400">{tunedCount === notes.length ? "All strings checked" : `${tunedCount} / ${notes.length} strings tuned`}</p>
                </div>
                <div className="grid grid-cols-3 gap-1.5 min-[360px]:grid-cols-4">
                  <button type="button" aria-pressed={targetIndex === null} className="workspace-secondary min-h-11 min-w-0 justify-center px-1.5 aria-pressed:border-brand-300/60 aria-pressed:bg-brand-300/20 max-md:min-h-11" onClick={() => setTargetIndex(null)}>Auto</button>
                  {notes.map((note, index) => (
                    <button key={index} type="button"
                      aria-label={`String ${notes.length - index}, ${noteName(note)}${confirmed.includes(note) ? ", tuned" : ""}`}
                      aria-pressed={targetIndex === index}
                      className={`workspace-secondary min-h-11 min-w-0 flex-col justify-center gap-0.5 px-1.5 aria-pressed:border-brand-300/60 aria-pressed:bg-brand-300/20 ${confirmed.includes(note) ? "border-emerald-300/45 text-emerald-200" : targetIndex === null && autoMatch === note ? "border-brand-300/45" : ""}`}
                      onClick={() => setTargetIndex(index)}
                    >
                      <span className="flex items-center gap-1 text-base leading-none">{noteName(note)}{confirmed.includes(note) && <Check className="size-3.5 text-emerald-300" aria-hidden="true" />}</span>
                      <span className="text-[11px] font-normal text-zinc-300">String {notes.length - index}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
          <section className="workspace-panel flex min-w-0 flex-col gap-4 p-3! sm:p-4!" aria-label="Tuner Settings">
            <header className="border-b border-white/10 pb-3">
              <p className="showprint-label">Setup</p>
              <h2 className="mt-1 text-lg font-bold">Instrument &amp; Tuning</h2>
            </header>
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold">Instrument</h3>
              <div className="grid grid-cols-2 gap-2">
                {tunerInstruments.map(({ id, name, detail }, index) => {
                  const Icon = id === "chromatic" ? AudioLines : id === "violin" || id === "ukulele" ? Music2 : Guitar;
                  return (
                    <button key={id} type="button" aria-pressed={instrumentIndex === index}
                      aria-label={`${name}, ${detail}`}
                      className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.035] px-2.5 py-2 text-left transition-colors hover:border-brand-300/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-200 aria-pressed:border-brand-300/60 aria-pressed:bg-brand-400/15 sm:px-3 max-md:min-h-11"
                      onClick={() => {
                        if (index === instrumentIndex) return;
                        setInstrumentIndex(index);
                        setPresetIndex(0);
                        setTargetIndex(null);
                      }}
                    >
                      <Icon aria-hidden="true" className="hidden size-4 shrink-0 text-brand-200 min-[360px]:block" />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-semibold leading-tight">{name}</span>
                        <span className="block text-xs text-zinc-400">{detail}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            {preset && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold">Tuning preset</h3>
                <div className="flex flex-wrap gap-2">
                  {instrument.presets.map(({ name }, index) => (
                    <button key={name} type="button" aria-pressed={presetIndex === index}
                      className="rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2.5 text-xs font-semibold transition-colors hover:border-brand-300/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-200 aria-pressed:border-brand-300/60 aria-pressed:bg-brand-400/15 aria-pressed:text-brand-100 max-md:min-h-11"
                      onClick={() => {
                        if (index === presetIndex) return;
                        setPresetIndex(index);
                        setTargetIndex(null);
                      }}
                    >{name}</button>
                  ))}
                </div>
              </div>
            )}
            <label className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-sm font-semibold">
              A4 reference
              <select className="workspace-input min-h-10 w-auto min-w-24 shrink-0 py-2" value={reference} onChange={(event) => setReference(Number(event.target.value))}>
                {referencePitches.map((value) => <option key={value} value={value}>{value} Hz</option>)}
              </select>
            </label>
          </section>
        </div>
      </div>
    );
  }

  if (!compact) return renderFullTuner();

  return (
    <>
      <button type="button" className="workspace-secondary px-3" aria-haspopup="dialog" onClick={() => { onOpen?.(); setExpanded(true); }}>
        <AudioLines aria-hidden="true" className="size-4" /> Quick Tune
      </button>
      {expanded && <WorkspaceDialog title={full ? "Instrument Tuner" : "Quick Tuner"} busy={false} onDismiss={() => {
        stop();
        setExpanded(false);
        setFull(false);
      }} wide={full}>
        {full ? renderFullTuner() : <div className="space-y-3">
          {renderReadout(true)}
          {preset && <div className="flex flex-wrap gap-1.5" aria-label="Target String">
            <button type="button" className="workspace-secondary px-2 aria-pressed:border-brand-300/70" aria-pressed={targetIndex === null} onClick={() => setTargetIndex(null)}>Auto</button>
            {notes.map((note, index) => <button type="button" key={index} className="workspace-secondary px-2 aria-pressed:border-brand-300/70" aria-pressed={targetIndex === index} onClick={() => setTargetIndex(index)}>{noteName(note)}{confirmed.includes(note) && <Check className="size-3.5 text-emerald-300" aria-label="Tuned" />}</button>)}
          </div>}
          {renderMicrophone(true)}
        </div>}
      </WorkspaceDialog>}
    </>
  );
}

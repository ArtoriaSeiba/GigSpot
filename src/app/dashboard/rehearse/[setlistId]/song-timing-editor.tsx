"use client";

import { useEffect, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import { compileChordHolds, mergeableChords, practiceMeters, type PracticeMeter, type SongTiming } from "@/lib/practice-bar-timing";
import { type chordSequence, type SongRehearsal } from "@/lib/song-rehearsal";
import { readSongTiming, songTimingSections, timingChartKey } from "@/lib/song-timing";
import { workspaceErrorMessage, workspaceMutation, workspaceRequest, type BandRole } from "@/lib/workspace-requests";

const meterOptions = Object.keys(practiceMeters).map((meter) => <option key={meter}>{meter}</option>);
type Chart = ReturnType<typeof chordSequence>;

export function SongTimingDialog({ song, chart, playingChart, section, practiceSettings, showPracticeSettings, onDismiss, onSaved }: {
  song: SongRehearsal & { id: string };
  chart: Chart;
  playingChart: Chart;
  section: number;
  practiceSettings: ReactNode;
  showPracticeSettings: boolean;
  onDismiss: () => void;
  onSaved: (practiceTiming: unknown) => void;
}) {
  const [access, setAccess] = useState<"loading" | "admin" | "member" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void workspaceRequest<BandRole>("/api/band/role", "Could not check your band role.", { signal: controller.signal })
      .then(({ role }) => { if (!controller.signal.aborted) setAccess(role === "ADMIN" ? "admin" : "member"); })
      .catch(() => { if (!controller.signal.aborted) setAccess("error"); });
    return () => controller.abort();
  }, [attempt]);

  async function save(timing: SongTiming) {
    if (busy || access !== "admin") return;
    setBusy(true);
    setError("");
    try {
      const { practiceTiming } = await workspaceMutation<Pick<SongRehearsal, "practiceTiming">>("/api/songs", "PATCH",
        { id: song.id, chartKey: timingChartKey(chart), timing }, "Could not save song timing.");
      toast.success("Song timing saved for the band.");
      onSaved(practiceTiming);
    } catch (failure) {
      setError(workspaceErrorMessage(failure, "Could not save song timing."));
    } finally {
      setBusy(false);
    }
  }

  return <WorkspaceDialog title="Song timing" busy={busy} wide onDismiss={onDismiss}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-(--gig-stroke) pb-3"><p className="wrap-break-word text-lg font-semibold text-brand-200">{song.title}</p><span className="text-xs uppercase tracking-widest text-zinc-400">Timing editor</span></div>
    <details open={showPracticeSettings || undefined} className="mb-4 rounded-lg border border-(--gig-stroke) bg-white/[0.02]">
      <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold">Practice settings</summary>
      <fieldset disabled={busy} className="px-3 pb-3 pt-1">{practiceSettings}</fieldset>
    </details>
    {access === "admin" ? (
      <SongTimingEditor chart={chart} playingChart={playingChart} initialSection={section} saved={song.practiceTiming} busy={busy} error={error} onSave={(timing) => void save(timing)} />
    ) : (
      <div className="space-y-3">
        {access === "loading" && <p role="status" className="text-sm text-zinc-300">Checking your band role…</p>}
        {access === "member" && <p className="text-sm text-zinc-300">Band admins can save timing for everyone. Open Practice Settings to adjust a section for this session.</p>}
        {access === "error" && <p role="alert" className="text-sm text-amber-200">Could not check your band role.</p>}
        {access === "error" && <button type="button" className="workspace-secondary" onClick={() => { setAccess("loading"); setAttempt((value) => value + 1); }}>Try again</button>}
      </div>
    )}
  </WorkspaceDialog>;
}

function SongTimingEditor({ chart, playingChart, initialSection, saved, busy, error, onSave }: {
  chart: Chart;
  playingChart: Chart;
  initialSection: number;
  saved: unknown;
  busy: boolean;
  error: string;
  onSave: (timing: SongTiming) => void;
}) {
  const sections = songTimingSections(chart);
  const playingSections = songTimingSections(playingChart);
  const usePlayingSymbols = playingSections.length === sections.length && sections.every(({ start, chords }, index) =>
    playingSections[index].start === start && playingSections[index].chords.length === chords.length);
  const [initialTiming] = useState(() => readSongTiming(chart, saved));
  const [draft, setDraft] = useState<SongTiming>(() => initialTiming ?? {
    defaultMeter: "4/4",
    sections: sections.map(({ chords }) => ({ meter: null, holds: chords.map(() => 4) })),
  });
  const [fill, setFill] = useState(1);
  const [selectedSection, setSelectedSection] = useState(() => sections[initialSection] ? initialSection : 0);
  const [applied, setApplied] = useState("");
  const compiled = sections.map(({ chords }, index) => {
    const { meter, holds } = draft.sections[index];
    return compileChordHolds(meter ?? draft.defaultMeter, holds, mergeableChords(chords));
  });
  const valid = compiled.every(Boolean);
  const validFill = Number.isInteger(fill) && fill >= 1;

  function applyBars(sectionIndex?: number) {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section, index) => {
        if (sectionIndex !== undefined && index !== sectionIndex) return section;
        const beats = practiceMeters[section.meter ?? current.defaultMeter];
        return { ...section, holds: section.holds.map(() => fill * beats) };
      }),
    }));
    setApplied(`Applied to ${sectionIndex === undefined ? "the whole song" : sections[sectionIndex].label}. Save song timing to keep the changes.`);
  }

  function changeMeter(meter: PracticeMeter | null, sectionIndex?: number) {
    setDraft((current) => {
      const defaultMeter = sectionIndex === undefined && meter ? meter : current.defaultMeter;
      return {
        defaultMeter,
        sections: current.sections.map((section, index) => {
          const override = index === sectionIndex ? meter : section.meter;
          const before = practiceMeters[section.meter ?? current.defaultMeter];
          const after = practiceMeters[override ?? defaultMeter];
          return { meter: override, holds: section.holds.map((hold) => Math.floor(hold / before) * after + hold % before) };
        }),
      };
    });
  }

  function changeHolds(sectionIndex: number, update: (holds: number[]) => number[]) {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section, index) => index === sectionIndex ? { ...section, holds: update(section.holds) } : section),
    }));
  }

  return <fieldset disabled={busy} className="space-y-4">
    <div className="space-y-1">
      <h3 className="text-sm font-semibold text-brand-200">Chord timing</h3>
      <p className="text-sm text-zinc-300">Set how long each chord holds. In 6/8, each numbered beat is an eighth note.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
      <label className="grid gap-1 text-sm font-medium">Song time signature
        <select className="workspace-input" value={draft.defaultMeter} onChange={(event) => changeMeter(event.target.value as PracticeMeter)}>
          {meterOptions}
        </select>
      </label>
      <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium">Selected section
        <select className="workspace-input" value={selectedSection} onChange={(event) => setSelectedSection(Number(event.target.value))}>
          {sections.map(({ label, start }, index) => <option key={start} value={index}>{label} · Chord {start + 1}</option>)}
        </select>
      </label>
    </div>
    <details className="rounded-lg border border-(--gig-stroke) bg-white/[0.02]"><summary className="cursor-pointer px-3 py-3 text-sm font-semibold">Bulk timing adjustments</summary><div className="space-y-3 px-3 pb-3"><div className="grid items-end gap-2 sm:grid-cols-[7rem_1fr_1fr]">
      <label className="grid gap-1 text-sm font-medium">Bars per chord
        <input className="workspace-input min-w-0 w-full" type="number" min={1} max={65536} value={fill || ""} onChange={(event) => setFill(event.target.valueAsNumber)} />
      </label>
      <button type="button" className="workspace-secondary" disabled={!validFill || sections[selectedSection].chords.length * fill > 65536}
        onClick={() => applyBars(selectedSection)}>Apply to section</button>
      <button type="button" className="workspace-secondary" disabled={!validFill || sections.some(({ chords }) => chords.length * fill > 65536)}
        onClick={() => applyBars()}>Apply to whole song</button>
    </div>
    <p role="status" className="text-xs text-zinc-400">{applied || "Replaces chord holds in the chosen range."}</p></div></details>
    {Boolean(saved && !initialTiming) && <p className="text-sm text-amber-200">The chord chart changed. Review the new timing before saving.</p>}
    <div className="space-y-2">
      {sections.map(({ label, start, chords }, sectionIndex) => {
        if (sectionIndex !== selectedSection) return null;
        const { meter, holds } = draft.sections[sectionIndex];
        const beats = practiceMeters[meter ?? draft.defaultMeter];
        const timing = compiled[sectionIndex];
        const mergeable = mergeableChords(chords);
        const length = timing && `${Math.floor(timing.length / beats)} bars${timing.length % beats ? ` + ${timing.length % beats} beats` : ""}`;
        return <section key={start} className="overflow-hidden rounded-xl border border-(--gig-stroke) bg-black/10">
          <h4 className="flex flex-wrap items-center gap-2 bg-brand-300/10 px-4 py-3 text-sm font-semibold text-brand-200">
            {label} <span className="font-normal text-zinc-400">Chord {start + 1} · {meter ?? draft.defaultMeter}{length ? ` · ${length}` : ""}</span>
          </h4>
          <div className="border-b border-(--gig-stroke) px-4 py-3">
            <label className="grid max-w-56 gap-1 text-sm">Section time signature
              <select className="workspace-input" value={meter ?? ""} onChange={(event) => changeMeter((event.target.value || null) as PracticeMeter | null, sectionIndex)}>
                <option value="">Use song default</option>{meterOptions}
              </select>
            </label></div><div className="hidden grid-cols-[minmax(0,1fr)_5rem_5rem] gap-3 border-b border-(--gig-stroke) bg-white/[0.03] px-4 py-2 text-xs font-medium text-zinc-400 sm:grid"><span>Chord / position</span><span>Hold bars</span><span>Extra beats</span></div><div className="max-h-[min(34vh,22rem)] overflow-y-auto divide-y divide-(--gig-stroke)">{chords.map(({ symbol }, chordIndex) => {
              const hold = holds[chordIndex];
              const position = timing?.starts[chordIndex];
              const id = start + chordIndex + 1;
              const setHold = (next: number) => changeHolds(sectionIndex, (current) => current.map((value, i) => i === chordIndex ? Math.max(0.5, next) : value));
              return <div key={id} className="grid grid-cols-2 items-center gap-3 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_5rem_5rem]">
                <div className="col-span-2 min-w-0 sm:col-span-1">
                  <p className="break-words font-medium">{id}. {usePlayingSymbols ? playingSections[sectionIndex].chords[chordIndex].symbol : symbol}</p>
                  {hold > 0 && position !== undefined && <p className="text-xs text-zinc-400">Section Bar {Math.floor(position / beats) + 1} · Beat {position % beats + 1}</p>}
                  {mergeable[chordIndex] && <button type="button" className="mt-1 text-xs text-brand-200 hover:underline" onClick={() => {
                    if (hold === 0) { setHold(beats); return; }
                    changeHolds(sectionIndex, (current) => {
                      const next = [...current];
                      let previous = chordIndex - 1;
                      while (next[previous] === 0) previous--;
                      next[previous] += hold;
                      next[chordIndex] = 0;
                      return next;
                    });
                  }}>{hold === 0 ? "Restore chord" : "Merge with previous"}</button>}
                </div>
                {hold === 0 ? <p className="col-span-2 text-xs text-zinc-400">Held with previous</p> : <>
                  <label className="grid gap-1 text-xs"><span className="sm:sr-only">Hold bars</span>
                    <input aria-label={`Hold Bars For Chord ${id}`} className="workspace-input min-w-0 px-2" type="number" min={0} max={65536}
                      value={Math.floor(hold / beats)} onChange={(event) => {
                        const bars = Number(event.target.value);
                        if (Number.isInteger(bars) && bars >= 0) setHold(bars * beats + hold % beats);
                      }} />
                  </label>
                  <label className="grid gap-1 text-xs"><span className="sm:sr-only">Extra beats</span>
                    <select aria-label={`Extra Beats For Chord ${id}`} className="workspace-input min-w-0 px-2" value={hold % beats}
                      onChange={(event) => setHold(Math.floor(hold / beats) * beats + Number(event.target.value))}>
                      {Array.from({ length: beats * 2 }, (_, i) => <option key={i} value={i / 2} disabled={i === 0 && hold < beats}>{i / 2}</option>)}
                    </select>
                  </label>
                </>}
              </div>;
            })}
          </div>
        </section>;
      })}
    </div>
    {!valid && <p role="status" className="text-sm text-amber-200">Check the chord durations before saving.</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--gig-stroke) pt-4"><p className="text-xs text-zinc-400">Saved timing applies to the band.</p><button type="button" className="workspace-primary max-sm:w-full" disabled={!valid} onClick={() => onSave(draft)}>
      {busy ? "Saving…" : "Save song timing"}
    </button></div>
  </fieldset>;
}

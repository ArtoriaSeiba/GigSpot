import Link from "next/link";
import { ArrowRight, AudioLines, ListMusic, Music2, PlayCircle } from "lucide-react";

export default function RehearsePage() {
  return (
    <div className="space-y-6 max-md:space-y-3">
      <header className="workspace-header">
        <div>
          <span className="showprint-label">Soundcheck</span><h1>Rehearse</h1>
          <p>Run through your setlist, tune your instrument, or practice chord changes.</p>
        </div>
      </header>

      <section className="setroom-rig workspace-panel" aria-labelledby="demo-title">
        <div className="setroom-rig-copy">
        <div className="space-y-2">
          <h2 id="demo-title" className="text-3xl font-bold tracking-tight sm:text-4xl max-md:text-xl!">AR Practice</h2>
          <p className="max-w-md text-sm leading-relaxed text-zinc-200">
            Practice guitar shapes, build a chord drill, or follow a song from your repertoire.
          </p>
        </div>
        <Link href="/dashboard/rehearse/demo" className="workspace-primary">
          <PlayCircle aria-hidden="true" className="size-4" /> Open AR Practice
        </Link>
        </div>
        <div className="setroom-rig-art" aria-hidden="true">
          <div className="setroom-rig-controls"><span /><span /><span /><b>GS / 01</b></div>
          <div className="setroom-rig-speaker"><AudioLines className="size-12" /></div>
        </div>
      </section>

      <div className="grid gap-3 min-[28rem]:grid-cols-2">
        <Link href="/dashboard/rehearse/stage" className="setroom-rig-link workspace-panel flex items-center gap-3 text-sm font-semibold">
          <ListMusic aria-hidden="true" className="size-5 shrink-0 text-brand-200" />
          Open Stage View
          <ArrowRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-brand-200" />
        </Link>
        <Link href="/dashboard/repertoire" className="setroom-rig-link workspace-panel flex items-center gap-3 text-sm font-semibold">
          <Music2 aria-hidden="true" className="size-5 shrink-0 text-brand-200" /> Open Repertoire
        </Link>
      </div>

      <section aria-labelledby="tuner-title" className="setroom-tuner workspace-panel relative isolate overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-36 right-0 -z-10 size-80 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between max-md:flex-col! max-md:items-stretch! max-md:gap-2">
          <div className="flex items-center gap-4 sm:gap-5 max-md:gap-2!">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-brand-300/25 bg-brand-400/15 text-brand-200 shadow-lg shadow-brand-950/40 sm:size-16 max-md:size-10!">
              <AudioLines aria-hidden="true" className="size-7" />
            </span>
            <div>
              <h2 id="tuner-title" className="text-xl font-bold tracking-tight sm:text-2xl max-md:text-base!">Instrument Tuner</h2>
              <p className="mt-1 text-sm text-zinc-300">Tune guitar, bass, ukulele, and more with your microphone.</p>
            </div>
          </div>
          <Link href="/dashboard/rehearse/tuner" className="workspace-primary min-h-12 shrink-0 justify-center px-6 max-md:min-h-11 max-md:px-3">
            Open Tuner <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}

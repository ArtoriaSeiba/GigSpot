"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { practiceClickTimeline, type ClickSection } from "@/lib/practice-bar-timing";

type ClickSession = { context: AudioContext; status: "starting" | "playing" | "paused"; changing?: boolean; interval?: number; frame?: number };

export function usePracticeClick() {
  const run = useRef<ClickSession | null>(null);
  const [beat, setBeat] = useState<{ index: number; bar: number; countIn: boolean } | null>(null);
  const [status, setStatus] = useState<"idle" | "playing" | "paused">("idle");
  const [error, setError] = useState("");

  const stop = useCallback(() => {
    const session = run.current;
    run.current = null;
    if (session) {
      window.clearInterval(session.interval);
      if (session.frame !== undefined) cancelAnimationFrame(session.frame);
      void session.context.close().catch(() => {});
    }
    setBeat(null);
    setStatus("idle");
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, [stop]);

  async function togglePause() {
    const session = run.current;
    if (!session || session.status === "starting" || session.changing) return;
    const pausing = session.status === "playing";
    session.changing = true;
    try {
      if (pausing) await session.context.suspend();
      else await session.context.resume();
      if (run.current !== session) return;
      session.status = pausing ? "paused" : "playing";
      setError("");
      setStatus(session.status);
    } catch {
      if (run.current === session) setError("Could not change playback. Try again.");
    } finally {
      session.changing = false;
    }
  }

  async function start(bpm: number, countInBars: number, onBeat: (index: number, section: number) => void,
    timing?: { sections: ClickSection[]; loop?: boolean }) {
    if (run.current) return;
    setError("");
    const sections = timing?.sections ?? [{ beatsPerBar: 4 }];
    const invalidSections = !sections.length || sections.some(({ beatsPerBar, length, beatTicks }, index) => (
      !Number.isInteger(beatsPerBar) || beatsPerBar < 1 ||
      (beatTicks !== undefined && beatTicks !== 2 && beatTicks !== 4) ||
      (length === undefined ? index < sections.length - 1 :
        !Number.isFinite(length) || length <= 0 || !Number.isInteger(length * 2))
    ));
    if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isInteger(countInBars) || countInBars < 0 || invalidSections) {
      setError("Check the tempo, count-in and section timing, then try again.");
      return;
    }

    let session: ClickSession | undefined;
    try {
      const context = new AudioContext();
      const active: ClickSession = { context, status: "starting" };
      session = active;
      run.current = active;
      setStatus("playing");
      await context.resume();
      if (run.current !== active) return;
      active.status = "playing";
      const duration = 60 / bpm / 4;
      const first = context.currentTime + 0.065;
      const { limit, at: positionAt } = practiceClickTimeline(sections, countInBars, timing?.loop ?? false);
      let scheduled = 0;
      let shown = -1;
      function schedule() {
        if (run.current !== active || active.status === "paused") return;
        const now = context.currentTime;
        scheduled = Math.max(scheduled, Math.ceil((now - first) / duration));
        while (scheduled < limit && first + scheduled * duration < now + 0.14) {
          const position = positionAt(scheduled);
          const at = first + scheduled++ * duration;
          if (!Number.isInteger(position.pulseBeat)) continue;
          const tone = context.createOscillator();
          const gain = context.createGain();
          tone.frequency.value = position.pulseBeat % position.beatsPerBar === 0 ? 1200 : 820;
          gain.gain.setValueAtTime(0.13, at);
          gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
          tone.connect(gain).connect(context.destination);
          tone.start(at);
          tone.stop(at + 0.055);
        }
      }
      function tick() {
        if (run.current !== active) return;
        const index = Math.floor((context.currentTime - first) / duration);
        if (index >= limit) { stop(); return; }
        if (index > shown) {
          shown = index;
          const { beat, pulseBeat, beatsPerBar, countIn, section } = positionAt(index);
          const next = { index: Math.floor(pulseBeat % beatsPerBar) + 1, bar: Math.floor(pulseBeat / beatsPerBar) + 1, countIn };
          setBeat((current) => current?.index === next.index && current.bar === next.bar && current.countIn === next.countIn ? current : next);
          if (!countIn) onBeat(beat, section);
        }
        if (run.current === active) active.frame = requestAnimationFrame(tick);
      }
      schedule();
      active.interval = window.setInterval(schedule, 25);
      active.frame = requestAnimationFrame(tick);
    } catch {
      if (!session || run.current === session) {
        stop();
        setError("Could not start the metronome. Try again.");
      }
    }
  }

  return { beat, status, error, start, stop, togglePause };
}

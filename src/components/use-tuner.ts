"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { makePitchDetector, nearestNote, noteFrequency } from "@/lib/tuner-pitch";

type TunerState =
  | { status: "idle" | "starting" }
  | { status: "listening"; hz: number | null; level: number; device: string; held: boolean; confirmed: number[]; lockedNote: number | null; tuningKey: string }
  | { status: "error"; message: string };

type Microphone = {
  context?: AudioContext;
  stream?: MediaStream;
  timer?: ReturnType<typeof setInterval>;
};

function release(input: Microphone | null) {
  if (!input) return;
  clearInterval(input.timer);
  input.stream?.getTracks().forEach((track) => track.stop());
  if (input.context && input.context.state !== "closed") void input.context.close().catch(() => {});
}

export function useTuner(pollInterval = 85, reference = 440, tuningKey = "") {
  const settings = useRef({ reference, tuningKey });
  useEffect(() => { settings.current = { reference, tuningKey }; }, [reference, tuningKey]);
  const microphone = useRef<Microphone | null>(null);
  const [state, setState] = useState<TunerState>({ status: "idle" });

  const disconnect = useCallback(() => {
    const active = microphone.current;
    microphone.current = null;
    release(active);
  }, []);

  const stop = useCallback(() => {
    disconnect();
    setState({ status: "idle" });
  }, [disconnect]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden && microphone.current) stop();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      disconnect();
    };
  }, [disconnect, stop]);

  async function start() {
    if (microphone.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
      setState({ status: "error", message: "Microphone tuning needs a supported browser on HTTPS or localhost." });
      return;
    }

    const current: Microphone = {};
    microphone.current = current;
    setState({ status: "starting" });
    try {
      const context = new AudioContext();
      current.context = context;
      const resume = context.resume();
      void resume.catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      if (microphone.current !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = stream;
      const tracks = stream.getAudioTracks();
      function onTracksEnded() {
        if (microphone.current !== current || tracks.some((track) => track.readyState === "live")) return;
        disconnect();
        setState({ status: "error", message: "The microphone disconnected. Reconnect it and try again." });
      }
      for (const track of tracks) track.addEventListener("ended", onTracksEnded, { once: true });
      // A device can disappear during startup, before the audio context resumes.
      onTracksEnded();
      if (microphone.current !== current) return;
      await resume;
      onTracksEnded();
      if (microphone.current !== current) return;

      const analyser = context.createAnalyser();
      analyser.fftSize = 8192;
      // Reduce handling rumble and high-frequency microphone hiss without
      // removing the low fundamentals of guitar and bass.
      const highpass = context.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 24;
      highpass.Q.value = 0.707;
      const lowpass = context.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 1800;
      lowpass.Q.value = 0.707;
      context.createMediaStreamSource(stream).connect(highpass).connect(lowpass).connect(analyser);
      // Keep the graph active while preventing microphone playback.
      const muted = context.createGain();
      muted.gain.value = 0;
      analyser.connect(muted).connect(context.destination);
      const samples = new Float32Array(analyser.fftSize);
      const detect = makePitchDetector(context.sampleRate, samples.length);
      let filtered: number | null = null;
      let lastPitchAt = -Infinity;
      let displayed: number | null = null;
      let lastDisplayAt = -Infinity;
      let recent: number[] = [];
      let candidate: number[] = [];
      let confirmed: number[] = [];
      let lockedNote: number | null = null;
      let stableNote: number | null = null;
      let stableSince = 0;
      let stableSamples = 0;
      let stableLastAt = -Infinity;
      let offSince = 0;
      let offNote: number | null = null;
      let key = settings.current.tuningKey;
      const device = tracks.find((track) => track.readyState === "live")?.label || "Default microphone";
      setState({ status: "listening", hz: null, level: 0, device, held: false, confirmed, lockedNote, tuningKey: key });
      current.timer = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let energy = 0, mean = 0;
        for (const sample of samples) { energy += sample * sample; mean += sample; }
        const level = Math.sqrt(Math.max(0, energy / samples.length - (mean / samples.length) ** 2));
        const hz = detect(samples);
        const now = performance.now();
        const near = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b)) < 75;
        if (hz && (filtered === null || near(hz, filtered))) {
          candidate = [];
          if (now - lastPitchAt >= 250) recent = [];
          recent.push(hz);
          if (recent.length > 5) recent.shift();
          const sorted = [...recent].sort((a, b) => a - b);
          const median = sorted[Math.floor(sorted.length / 2)];
          filtered = filtered === null ? median : filtered * (median / filtered) ** (recent.length === 1 ? 0.6 : 0.3);
          lastPitchAt = now;
        } else if (hz) {
          if (candidate.length && !near(hz, candidate[candidate.length - 1])) candidate = [];
          candidate.push(hz);
          // Confirm a different pitch before switching strings or octaves.
          if (candidate.length >= 3) {
            recent = [...candidate];
            filtered = [...candidate].sort((a, b) => a - b)[1];
            candidate = [];
            lastPitchAt = now;
          }
        } else {
          candidate = [];
        }
        if (now - lastPitchAt >= 1800) {
          filtered = null;
          recent = [];
        }
        const { reference, tuningKey } = settings.current;
        if (key !== tuningKey) {
          key = tuningKey;
          confirmed = [];
          lockedNote = stableNote = null;
          stableSamples = 0;
          offSince = 0;
        }
        const note = hz === null ? null : nearestNote(hz, reference);
        const rawCents = hz !== null && note !== null ? Math.abs(1200 * Math.log2(hz / noteFrequency(note, reference))) : Infinity;
        const displayCents = filtered !== null && note !== null ? Math.abs(1200 * Math.log2(filtered / noteFrequency(note, reference))) : Infinity;
        if (note !== null && rawCents <= 5 && displayCents <= 5) {
          offSince = 0;
          // Accumulate actual in-tune readings across short gaps between plucks,
          // never count silence as evidence and reset when the pitch disagrees.
          if (stableNote !== note || now - stableLastAt > 650 || now - stableSince > 1600) {
            stableNote = note;
            stableSince = now;
            stableSamples = 0;
          }
          stableLastAt = now;
          stableSamples++;
          if (stableSamples >= 4 && now - stableSince >= 250) {
            lockedNote = note;
            if (!confirmed.includes(note)) confirmed = [...confirmed, note];
          }
        } else {
          if (note !== null || now - stableLastAt > 650) {
            stableNote = null;
            stableSamples = 0;
          }
          if (note !== null && rawCents > 8 && displayCents > 8) {
            if (!offSince || note !== offNote) { offSince = now; offNote = note; }
            if (now - offSince >= 350) {
              confirmed = confirmed.filter((value) => value !== note);
              if (lockedNote === note) lockedNote = null;
            }
          } else offSince = 0;
        }
        if (filtered === null || (lockedNote !== null && nearestNote(filtered, reference) !== lockedNote)) lockedNote = null;
        // Sample the display more slowly than the detector, so the tuning
        // needle and numerical feedback do not jump on every audio frame.
        if (filtered === null || displayed === null || !near(filtered, displayed) || now - lastDisplayAt >= 260) {
          displayed = filtered;
          lastDisplayAt = now;
        }
        setState({ status: "listening", hz: displayed, level, device, held: displayed !== null && now - lastPitchAt >= 350, confirmed, lockedNote, tuningKey: key });
      }, pollInterval);
    } catch (error) {
      if (microphone.current !== current) return;
      disconnect();
      const message = error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone access was denied. Allow it in your browser and try again."
        : error instanceof DOMException && error.name === "NotFoundError"
          ? "No microphone found. Connect one and try again."
          : "Couldn’t start the microphone. Check that it’s available and try again.";
      setState({ status: "error", message });
    }
  }

  return { state, start, stop };
}

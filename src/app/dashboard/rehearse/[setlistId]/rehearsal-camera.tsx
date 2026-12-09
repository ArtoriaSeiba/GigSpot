"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import Link from "next/link";
import styles from "./ar-practice.module.css";
import { usePracticeClick } from "@/components/use-practice-click";
import { chordVariations } from "@/lib/practice-chords";
import { workspaceRequest } from "@/lib/workspace-requests";
import { PracticeChart } from "./practice-chart";
import { BarTimingEditor } from "./bar-timing-editor";
import { SongTimingDialog } from "./song-timing-editor";
import { chordAtPracticeBeat, compileChordHolds, mergeableChords, practiceMeters, type BarTiming, type ClickSection } from "@/lib/practice-bar-timing";
import { readSongTiming, songTimingSections } from "@/lib/song-timing";
import { PracticeLibrary, PracticeLibraryOverview, PracticeSongPicker, ShapeDiagram } from "./practice-library";
import { Camera, CameraOff, NotebookPen, Settings, Maximize, Minimize, Pause, Play, Printer, RefreshCw, RotateCcw, SkipBack, SkipForward, SlidersHorizontal, Trash2 } from "lucide-react";
import type { HandLandmarker as HandLandmarkerType, HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { arucoToSVGString } from "aruco-marker";
import { WorkspaceDialog } from "@/components/workspace-dialog";
import { SongRehearsalDetails } from "@/components/song-rehearsal-details";
import { RehearsalTuner } from "@/components/rehearsal-tuner";
import { chartForPlaying, chordSequence, MAX_BPM, MIN_BPM, rehearsalNeighbor, type SongRehearsal } from "@/lib/song-rehearsal";
import { basicFretboard, calibratedFretboard, calibrationFret, calibrationStorageKey, fretCenter, fretPosition, quadMapping, readGuitarCalibrations, videoPoint, type GuitarCalibration, type Point } from "@/lib/fretboard-calibration";
import { makeMarkerFilter, markerCrop } from "@/lib/aruco-stability";
import { chooseFrettingHand, clearlyMovedFromFret, fingerPad, fingertips, fretContactArea, fretFeedbackState, frettingHandCrop, matchFretTargets, partiallyHiddenFret, retainedFretPosition, updateFretFeedback, type FretTarget } from "@/lib/fretboard-fingers";
import { handLandmarkerOptions, visionWasmPath } from "./rehearsal-vision";

export type RehearsalSong = SongRehearsal & {
  id: string;
  artist: string | null;
};

function clickSection(timing: BarTiming): ClickSection {
  return { beatsPerBar: practiceMeters[timing.meter], length: timing.length, beatTicks: timing.meter.endsWith("/8") ? 2 : 4 };
}

type Detector = { detect(image: ImageData): { id: number; corners: Point[] }[] };
type DetectorModule = { AR?: { Detector?: new (options?: { dictionaryName: string }) => Detector } };
type HandSample = Pick<HandLandmarkerResult, "landmarks" | "handednesses">;
type TrackedHand = { time: number; epoch: number; hand: Point[]; boardHand: (Point | null)[] };
type HandWorker = {
  worker: Worker;
  busy: boolean;
  receive?: (sample: HandSample) => void;
  fallback: () => void;
  deadline?: number;
};
type CameraStatus = "off" | "starting" | "ready" | "error";
type PlaybackMode = "song" | "section" | "click" | "queue";
type Facing = "user" | "environment";

// Chord definitions for guitar:
// strings: [lowE (0), A (1), D (2), G (3), B (4), highE (5)]
// frets: -1 / "X" for mute, 0 for open, 1..4 for fret number
// fingers: null for open/mute, 1=Index, 2=Middle, 3=Ring, 4=Pinky
type PracticeShape = { symbol: string; variation: string };

const practiceControlsDelay = 3500;
const touchPointerQuery = "(any-pointer: coarse)";

function subscribeToTouchPointer(onChange: () => void) {
  const query = window.matchMedia(touchPointerQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const markerScanWidth = 800;
const fullMarkerScanInterval = 200;
const handGracePeriod = 280;
const markerGracePeriod = 240;
const fingerColors = [
  { number: 1, label: "Index", color: "#06b6d4" },
  { number: 2, label: "Middle", color: "#6366f1" },
  { number: 3, label: "Ring", color: "#a855f7" },
  { number: 4, label: "Pinky", color: "#ec4899" },
];
const matchColor = "#10b981";

const TARGET_MARKER_ID = 0;
const calibrationSteps = [
  "Low E at the nut", "High E at the nut",
  "High E at the third fret wire", "Low E at the third fret wire",
  "High E at the fifth fret wire", "Low E at the fifth fret wire",
];

const markerSVG: string = arucoToSVGString(TARGET_MARKER_ID);
function songTempo(song?: RehearsalSong) {
  const tempo = song?.tempo ?? song?.originalTempo;
  return typeof tempo === "number" && tempo > 0 ? Math.max(MIN_BPM, Math.min(tempo, MAX_BPM)) : 100;
}

function cameraErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Allow camera access in your browser’s site settings, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found for this selection. Try the other camera.";
  if (name === "NotReadableError") return "Your camera may be in use by another app. Close it and try again.";
  return "The camera could not start. Check the connection and try again.";
}

export function RehearsalCamera({ songs, setlist }: {
  songs: RehearsalSong[];
  setlist?: { name: string; gigTitle: string };
}) {
  const practiceRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [screenMode, setScreenMode] = useState<"inline" | "native" | "focus">("inline");
  const [calibrations, setCalibrations] = useState<{ profiles: GuitarCalibration[]; selected: string }>({ profiles: [], selected: "" });
  const [draft, setDraft] = useState<Point[] | null>(null);
  const [guitarName, setGuitarName] = useState("");
  const [calibrationError, setCalibrationError] = useState("");
  const [snapshot, setSnapshot] = useState<{ image: string; corners: Point[]; width: number; height: number } | null>(null);
  const [keyboardCursor, setKeyboardCursor] = useState<Point | null>(null);
  const [draftFret, setDraftFret] = useState<3 | 5>(calibrationFret);
  const [reviewingSaved, setReviewingSaved] = useState(false);
  const activeCalibration = calibrations.profiles.find(({ id }) => id === calibrations.selected);
  const marking = Boolean(draft && !reviewingSaved && draft.length < calibrationSteps.length);
  const anchors = draft && !marking ? draft : activeCalibration?.anchors;
  const referenceFret = draft ? draftFret : activeCalibration?.referenceFret ?? 3;
  const expanded = screenMode !== "inline";

  useEffect(() => {
    const frame = requestAnimationFrame(() => setCalibrations(readGuitarCalibrations()));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    function syncFullscreen() {
      setScreenMode((mode) => mode === "focus" ? mode : document.fullscreenElement === practiceRef.current ? "native" : "inline");
    }
    function exitFocus(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
        setScreenMode((mode) => mode === "focus" ? "inline" : mode);
      }
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("keydown", exitFocus);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("keydown", exitFocus);
    };
  }, []);

  async function toggleScreen() {
    setControlsVisible(true);
    if (screenMode === "focus") {
      setScreenMode("inline");
      return;
    }
    const practice = practiceRef.current;
    if (!practice) return;
    if (document.fullscreenElement === practice) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    try {
      if (!document.fullscreenEnabled) {
        setScreenMode("focus");
        return;
      }
      const phoneOrTablet = window.matchMedia("(pointer: coarse) and (max-width: 80rem)").matches;
      await practice.requestFullscreen();
      if (phoneOrTablet && document.fullscreenElement === practice) {
        const orientation = window.screen.orientation as (ScreenOrientation & { lock?: (type: "landscape") => Promise<void> }) | undefined;
        try {
          await orientation?.lock?.("landscape");
        } catch {
          // Some mobile browsers only let people rotate the device themselves.
        }
      }
    } catch {
      if (practice.isConnected) setScreenMode("focus");
    }
  }
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarkerType | null>(null);
  const handWorkerRef = useRef<HandWorker | null>(null);
  const arucoDetectorRef = useRef<Detector | null>(null);
  const frettingLandmarksRef = useRef<{ x: number; y: number; z?: number }[] | null>(null);
  const smoothedCornersRef = useRef<Point[] | null>(null);
  const lastMarkerSeenTimeRef = useRef(0);

  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("off");
  const [cameraError, setCameraError] = useState("");
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [cameraFacing, setCameraFacing] = useState<Facing>("user");
  const [actualFacing, setActualFacing] = useState<string>();
  const [modelStatus, setModelStatus] = useState<"loading" | "ready" | "error">("loading");
  const [modelAttempt, setModelAttempt] = useState(0);
  const [detectorReady, setDetectorReady] = useState(false);
  const [isRightHandedPlayer, setIsRightHandedPlayer] = useState(true);
  const [swapHandLabels, setSwapHandLabels] = useState(false);
  const [isMarkerDetected, setIsMarkerDetected] = useState(false);
  const [detectedMarkerId, setDetectedMarkerId] = useState<number | null>(null);
  const [toolDialog, setToolDialog] = useState<"settings" | "marker" | "chart" | "tempo" | "bars" | "library" | "songs" | "notes" | "delete-profile" | null>(null);

  const [nutOffsetRatio, setNutOffsetRatio] = useState(0.35);
  const [fretSpacingRatio, setFretSpacingRatio] = useState(1.20);
  const [neckWidthRatio, setNeckWidthRatio] = useState(1.65);
  const [invertNeckDirection, setInvertNeckDirection] = useState(false);

  const [songIndex, setSongIndex] = useState(0);
  const [currentChordIndex, setCurrentChordIndex] = useState(0);
  const click = usePracticeClick();
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const sectionPlayButtonRef = useRef<HTMLButtonElement>(null);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode | null>(null);
  const [lastSongPlayback, setLastSongPlayback] = useState<"song" | "section" | null>(null);
  const stopClick = click.stop;
  const [loopSection, setLoopSection] = useState(false);
  const [countInBars, setCountInBars] = useState(0);
  const [speed, setSpeed] = useState(100);
  const [automaticChoice, setAutomatic] = useState<boolean | null>(null);
  const [beatsPerChord, setBeatsPerChord] = useState(4);
  const [songBeats, setSongBeats] = useState<Record<string, Record<number, number>>>({});
  const [songBars, setSongBars] = useState<Record<string, Record<number, BarTiming>>>({});
  const [savedSongTimings, setSavedSongTimings] = useState<Record<string, unknown>>({});
  const [freeChord, setFreeChord] = useState<PracticeShape>({ symbol: "Am", variation: "default" });
  const [queue, setQueue] = useState<PracticeShape[]>([]);
  const [queueMode, setQueueMode] = useState(false);
  const [chosenSong, setChosenSong] = useState<RehearsalSong>();
  const [freeMode, setFreeMode] = useState(false);
  const [library, setLibrary] = useState<RehearsalSong[] | null>(null);
  const [libraryError, setLibraryError] = useState(false);
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [bpmText, setBpmText] = useState(() => String(songTempo(songs[0])));
  const [lockedFingersCount, setLockedFingersCount] = useState(0);
  const [showTrackingCheck, setShowTrackingCheck] = useState(false);
  const [trackingTiming, setTrackingTiming] = useState("");
  const [handVisible, setHandVisible] = useState(false);
  const touchPointer = useSyncExternalStore(
    subscribeToTouchPointer,
    () => window.matchMedia(touchPointerQuery).matches,
    () => false,
  );
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsTimer = useRef<number | undefined>(undefined);
  const canAutoHide = touchPointer && expanded && cameraStatus === "ready" && draft === null && !showTrackingCheck && modelStatus !== "error";
  const controlsHidden = canAutoHide && !toolDialog && !controlsVisible;

  const restartControlsTimer = useCallback(function restart() {
    window.clearTimeout(controlsTimer.current);
    if (!canAutoHide || toolDialog) return;
    controlsTimer.current = window.setTimeout(() => {
      const practice = practiceRef.current;
      const active = document.activeElement;
      if (practice?.querySelector("dialog[open]") || (active && practice?.contains(active) && active.matches(":focus-visible"))) {
        restart();
        return;
      }
      setControlsVisible(false);
    }, practiceControlsDelay);
  }, [canAutoHide, toolDialog]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    restartControlsTimer();
  }, [restartControlsTimer]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(revealControls);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(controlsTimer.current);
    };
  }, [revealControls]);

  const song = freeMode ? undefined : chosenSong ?? songs[songIndex];
  const arrangement = useMemo(() => song ? chartForPlaying(song, true) : null, [song]);
  const chart = useMemo(() => chordSequence(arrangement?.preview?.text ?? ""), [arrangement]);
  const rawChart = useMemo(() => chordSequence(song?.chordChart ?? ""), [song?.chordChart]);
  const savedSongTiming = song ? savedSongTimings[song.id] ?? song.practiceTiming : undefined;
  const practiceSections = useMemo(() => songTimingSections(chart), [chart]);
  const bandBars = useMemo(() => {
    const saved = readSongTiming(rawChart, savedSongTiming);
    if (!saved || saved.sections.length !== practiceSections.length) return null;
    return saved.sections.map(({ meter, holds }, index) => {
      const { chords } = practiceSections[index];
      if (holds.length !== chords.length) return null;
      return compileChordHolds(meter ?? saved.defaultMeter, holds, mergeableChords(chords));
    });
  }, [rawChart, savedSongTiming, practiceSections]);
  const hasSongTiming = Boolean(bandBars?.every(Boolean));
  const automatic = automaticChoice ?? hasSongTiming;
  const freeEntries = useMemo(() => queueMode && queue.length ? queue : [freeChord], [queueMode, queue, freeChord]);
  const freeSteps = useMemo(() => freeEntries.map(({ symbol }) => ({ symbol, section: 0 })), [freeEntries]);
  const progression = song ? chart.chords : freeSteps;
  const { sections } = chart;
  const capo = arrangement?.capo ?? 0;
  const step = progression[currentChordIndex];
  const currentChordKey = step?.symbol ?? "";
  const tuning = song?.tuning?.trim().toLowerCase().replace(/[\s(),/-]/g, "") ?? "";
  const standardTuning = /^(?:standard(?:tuning)?)?(?:eadgbe)?$/.test(tuning);
  const currentChord = standardTuning
    ? chordVariations(currentChordKey).find(({ id }) => id === (!song ? freeEntries[currentChordIndex]?.variation : "default"))?.shape
    : undefined;
  const section = step ? sections[step.section] : undefined;
  const sectionEnd = step ? (sections[step.section + 1]?.start ?? progression.length) - 1 : -1;
  const defaultPlaybackMode: PlaybackMode = !automatic ? "click" : !song ? "queue" : hasSongTiming && !loopSection ? "song" : "section";
  const currentPlaybackMode = playbackMode ?? defaultPlaybackMode;
  const restartMode = lastSongPlayback ?? currentPlaybackMode;
  const restartLabel = restartMode === "song" ? "Restart Song" : song ? "Restart Section" : "Restart Practice";
  const mainPlaybackMode: PlaybackMode = song && hasSongTiming && automatic ? "song" : defaultPlaybackMode;
  const loopRange = song && currentPlaybackMode === "section" && loopSection && section ? { start: section.start, end: sectionEnd }
    : !song && queueMode && progression.length > 1 ? { start: 0, end: progression.length - 1 } : undefined;
  const previousIndex = rehearsalNeighbor(currentChordIndex, -1, progression.length, loopRange);
  const nextIndex = rehearsalNeighbor(currentChordIndex, 1, progression.length, loopRange);
  const canProjectShape = Boolean(currentChord && (!capo || activeCalibration));
  const parsedBpm = Number(bpmText);
  const bpm = Number.isFinite(parsedBpm) && parsedBpm >= MIN_BPM && parsedBpm <= MAX_BPM ? parsedBpm : songTempo(song);
  const practiceBpm = Math.max(MIN_BPM, Math.round(bpm * speed / 100));
  const shapeSignature = currentChord ? [currentChord.frets.join(","), currentChord.fingers.join(","), currentChord.barre, capo].join("|") : "";
  const getTrackingDisplay = useEffectEvent(() => ({ currentChord, step, shapeSignature, capo, canProjectShape, showTrackingCheck }));
  const suspendCamera = useEffectEvent(() => {
    if (document.hidden && cameraEnabled) stopCamera();
  });

  useEffect(() => {
    const onVisibility = () => suspendCamera();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (cameraStatus !== "ready") return;
    let cancelled = false;
    let worker: Worker | undefined;
    let workerDeadline: number | undefined;
    let fallbackDeadline: number | undefined;
    let fallbackExpired = false;

    async function initHandFallback() {
      fallbackDeadline = window.setTimeout(() => {
        fallbackExpired = true;
        if (!cancelled) setModelStatus("error");
      }, 15_000);
      try {
        const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
        const vision = await FilesetResolver.forVisionTasks(visionWasmPath);
        if (cancelled || fallbackExpired) return;
        let landmarker: HandLandmarkerType;
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, handLandmarkerOptions("GPU"));
        } catch {
          if (cancelled || fallbackExpired) return;
          landmarker = await HandLandmarker.createFromOptions(vision, handLandmarkerOptions("CPU"));
        }
        if (cancelled || fallbackExpired) landmarker.close();
        else {
          landmarkerRef.current = landmarker;
          setModelStatus("ready");
        }
      } catch {
        if (!cancelled) setModelStatus("error");
      } finally {
        window.clearTimeout(fallbackDeadline);
      }
    }

    function startHandFallback() {
      if (cancelled || !worker) return;
      window.clearTimeout(workerDeadline);
      window.clearTimeout(handWorkerRef.current?.deadline);
      worker.terminate();
      worker = undefined;
      handWorkerRef.current = null;
      void initHandFallback();
    }

    async function initVision() {
      try {
        const imported = await import("js-aruco2") as DetectorModule & { default?: DetectorModule };
        if (cancelled) return;
        const ArucoDetector = (imported.default?.AR ?? imported.AR)?.Detector;
        if (!ArucoDetector) throw new Error("ArUco detector unavailable");
        // The generated printable marker uses the original ArUco dictionary.
        const printedMarkers = new ArucoDetector({ dictionaryName: "ARUCO" });
        const legacyMarkers = new ArucoDetector();
        let scanLegacyAfter = 0;
        let legacyTracking = false;
        arucoDetectorRef.current = {
          detect(image) {
            const markers = printedMarkers.detect(image);
            const printed = markers.find(({ id }) => id === TARGET_MARKER_ID);
            if (printed) {
              legacyTracking = false;
              return [printed];
            }
            const now = performance.now();
            if (!legacyTracking && now < scanLegacyAfter) return [];
            scanLegacyAfter = now + 200;
            const legacy = legacyMarkers.detect(image).find(({ id }) => id === TARGET_MARKER_ID);
            legacyTracking = Boolean(legacy);
            return legacy ? [legacy] : [];
          },
        };
        setDetectorReady(true);

        if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap !== "function") {
          void initHandFallback();
          return;
        }
        try {
          worker = new Worker(new URL("./rehearsal-hand.worker.ts", import.meta.url), { type: "module" });
        } catch {
          void initHandFallback();
          return;
        }
        const engine: HandWorker = { worker, busy: false, fallback: startHandFallback };
        workerDeadline = window.setTimeout(startHandFallback, 8000);
        worker.onerror = startHandFallback;
        worker.onmessage = ({ data }: MessageEvent<{ type: "ready" | "error" } | (HandSample & { type: "sample" })>) => {
          if (cancelled || !worker) return;
          if (data.type === "error") startHandFallback();
          if (data.type === "ready") {
            window.clearTimeout(workerDeadline);
            handWorkerRef.current = engine;
            setModelStatus("ready");
          }
          if (data.type === "sample") {
            window.clearTimeout(engine.deadline);
            engine.busy = false;
            engine.receive?.(data);
            engine.receive = undefined;
          }
        };
      } catch (error) {
        if (!cancelled) {
          console.error("Could not start AR tracking", error);
          setModelStatus("error");
        }
      }
    }

    void initVision();
    return () => {
      cancelled = true;
      window.clearTimeout(workerDeadline);
      window.clearTimeout(fallbackDeadline);
      window.clearTimeout(handWorkerRef.current?.deadline);
      worker?.terminate();
      handWorkerRef.current = null;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      arucoDetectorRef.current = null;
      frettingLandmarksRef.current = null;
    };
  }, [cameraStatus, modelAttempt]);

  useEffect(() => {
    const video = videoRef.current;
    if (!cameraEnabled || !video) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let watchdog: number | undefined;

    function stopStream() {
      window.clearInterval(watchdog);
      for (const track of stream?.getTracks() ?? []) {
        track.removeEventListener("ended", handleEnded);
        track.stop();
      }
      if (stream && video?.srcObject === stream) video.srcObject = null;
    }

    function handleEnded() {
      stopStream();
      setCameraError("The camera disconnected. Reconnect it or try the other camera.");
      setCameraStatus("error");
    }

    async function startStream(element: HTMLVideoElement) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("Camera access requires a supported browser on HTTPS or localhost.");
          setCameraStatus("error");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: cameraFacing, width: { ideal: 1280, max: 1280 }, height: { ideal: 720, max: 1280 }, frameRate: { ideal: 30, max: 30 } },
          audio: false,
        });
        if (cancelled) {
          stopStream();
          return;
        }
        const track = stream.getVideoTracks()[0];
        if (!track) throw new Error("No video track");
        track.addEventListener("ended", handleEnded);
        element.srcObject = stream;
        await element.play();
        if (!cancelled && track.readyState !== "ended") {
          setActualFacing(track.getSettings().facingMode);
          setCameraStatus("ready");
          let lastTime = element.currentTime;
          let lastFrameAt = performance.now();
          watchdog = window.setInterval(() => {
            if (element.currentTime !== lastTime) {
              lastTime = element.currentTime;
              lastFrameAt = performance.now();
            } else if (!document.hidden && performance.now() - lastFrameAt > 3500) {
              stopStream();
              setCameraError("The camera stopped delivering frames. Restart it to continue.");
              setCameraStatus("error");
            }
          }, 500);
        }
      } catch (error) {
        stopStream();
        if (!cancelled) {
          setCameraError(cameraErrorMessage(error));
          setCameraStatus("error");
        }
      }
    }

    void startStream(video);
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [cameraEnabled, cameraAttempt, cameraFacing]);

  // Main Detection Loop (ArUco Marker Tracking + MediaPipe Finger Hit Detection)
  useEffect(() => {
    if (cameraStatus !== "ready") return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!video || !canvas || !ctx) {
      const frame = requestAnimationFrame(() => {
        setCameraError("Canvas rendering is unavailable in this browser.");
        setCameraStatus("error");
        setCameraEnabled(false);
      });
      return () => cancelAnimationFrame(frame);
    }
    const source = video, overlayCanvas = canvas, overlay = ctx;
    const frameCallback = typeof video.requestVideoFrameCallback === "function";
    let frameId: number;
    let lastVideoTime = -1;
    let lastFullScan = -Infinity;
    let lastMarkerScan = -Infinity;
    let lastHandScan = -Infinity;
    let lastHandSeen = -Infinity;
    let handScanInterval = 55;
    let lastMarkerId: number | undefined;
    let markerScanCorners: Point[] | null = null;
    let lastStep: typeof step;
    let lastShapeSignature = "";
    let lastHandVisible: boolean | undefined;
    let lastHits: number | undefined;
    let markerMs = 0, handMs = 0, timingAt = -Infinity;
    let cancelled = false;
    let markerEpoch = 0;
    const pendingHand: { sample: TrackedHand | null } = { sample: null };
    let targets: FretTarget[] = [];
    let positionMatches = new Map<number, number>();
    const fingerMatches: ReturnType<typeof updateFretFeedback>[] = [];
    const reliableHands: (TrackedHand["boardHand"] | undefined)[] = [];
    const obscuredTargets: boolean[] = [];
    let fullFrameUntil = 0;
    let previousHandCrop: ReturnType<typeof frettingHandCrop> = null;
    let handCanvas: HTMLCanvasElement | undefined;
    const board = anchors ? calibratedFretboard(anchors, referenceFret) : null;
    const filterMarker = makeMarkerFilter(anchors ?? draft ?? []);
    if (!offscreenCanvasRef.current) offscreenCanvasRef.current = document.createElement("canvas");
    const off = offscreenCanvasRef.current;
    const offCtx = off.getContext("2d", { willReadFrequently: true });

    function approximateBoard(corners: Point[]) {
      return basicFretboard(corners, nutOffsetRatio, fretSpacingRatio, neckWidthRatio, invertNeckDirection);
    }

    function scheduleFrame() {
      frameId = frameCallback ? source.requestVideoFrameCallback(renderLoop) : requestAnimationFrame(renderLoop);
    }

    function renderLoop(now: number, metadata?: VideoFrameCallbackMetadata) {
      scheduleFrame();
      const video = source, canvas = overlayCanvas;
      const landmarker = landmarkerRef.current;
      const arucoDetector = arucoDetectorRef.current;

      const videoTime = metadata?.mediaTime ?? video.currentTime;
      if (video.readyState >= 2 && videoTime !== lastVideoTime) {
        lastVideoTime = videoTime;
        const { currentChord, step, shapeSignature, capo, canProjectShape, showTrackingCheck } = getTrackingDisplay();
        if (step !== lastStep) {
          lastStep = step;
          lastHits = undefined;
        }
        if (shapeSignature !== lastShapeSignature) {
          pendingHand.sample = null;
          markerEpoch++;
          fingerMatches.length = 0;
          reliableHands.length = obscuredTargets.length = 0;
          positionMatches.clear();
          lastHits = 0;
          setLockedFingersCount(0);
          targets = currentChord?.frets.flatMap((fret, string) => {
            const finger = currentChord.fingers[string];
            return typeof fret === "number" && fret > 0 && finger
              ? [{ string, fret: fret + capo, finger, barre: finger === 1 && currentChord.barre === fret }] : [];
          }) ?? [];
          lastShapeSignature = shapeSignature;
        }
        const frameTime = now;
        const ctx = overlay;
        if (ctx) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth || 1280;
            canvas.height = video.videoHeight || 720;
            markerEpoch++;
            previousHandCrop = null;
            fullFrameUntil = 0;
            smoothedCornersRef.current = null;
            lastMarkerSeenTimeRef.current = 0;
            setIsMarkerDetected(false);
            setLockedFingersCount(0);
          }

          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const W = canvas.width;
          const H = canvas.height;

          // -------------------------------------------------------------
          // 1. RUN ARUCO DETECTION IN FRAME
          // -------------------------------------------------------------
          const previous = smoothedCornersRef.current;
          const engine = handWorkerRef.current;
          const handDue = !draft && canProjectShape && frameTime - lastHandScan >= (engine ? 50 : handScanInterval)
            && Boolean(engine ? !engine.busy : landmarker);
          let frameCorners: Point[] | undefined;
          if (arucoDetector && offCtx && (handDue || frameTime - lastMarkerScan >= (previous ? 26 : 58))) {
            const started = performance.now();
            lastMarkerScan = frameTime;
            const crop = previous && frameTime - lastMarkerSeenTimeRef.current < 150 ? markerCrop(markerScanCorners ?? previous, W, H) : null;
            const fullScan = W > markerScanWidth && frameTime - lastMarkerSeenTimeRef.current > 90
              && frameTime - lastFullScan >= fullMarkerScanInterval;
            function scan(x: number, y: number, width: number, height: number, outputWidth: number) {
              if (!offCtx || !arucoDetector || !video) return null;
              const outputHeight = Math.max(1, Math.round(height * outputWidth / width));
              if (off.width !== outputWidth || off.height !== outputHeight) {
                off.width = outputWidth;
                off.height = outputHeight;
              }
              offCtx.drawImage(video, x, y, width, height, 0, 0, outputWidth, outputHeight);
              const found = arucoDetector.detect(offCtx.getImageData(0, 0, outputWidth, outputHeight));
              const target = found.find(({ id }) => id === TARGET_MARKER_ID);
              return target && {
                id: target.id,
                corners: target.corners.map((corner) => ({ x: x + corner.x * width / outputWidth, y: y + corner.y * height / outputHeight })),
              };
            }
            const cropResult = crop && crop.width > 0 && crop.height > 0
              ? scan(crop.x, crop.y, crop.width, crop.height, Math.min(384, Math.max(64, Math.ceil(crop.width / 32) * 32))) : null;
            // Keep a recent good lock through a single missed crop. Reacquire over the frame if it persists.
            const frameScan = !cropResult && (!crop || frameTime - lastMarkerSeenTimeRef.current > 70);
            if (frameScan && fullScan) lastFullScan = frameTime;
            const targetMarker = cropResult ?? (frameScan ? scan(0, 0, W, H, fullScan ? W : Math.min(W, markerScanWidth)) : null);
            const swapped = targetMarker?.id !== lastMarkerId;
            const filtered = targetMarker && filterMarker(targetMarker.corners, frameTime, !previous || swapped);
            if (targetMarker && filtered) {
              frameCorners = targetMarker.corners;
              if (!previous || swapped) {
                fingerMatches.length = 0;
                reliableHands.length = obscuredTargets.length = 0;
                positionMatches.clear();
                frettingLandmarksRef.current = null;
                lastHandSeen = -Infinity;
                markerEpoch++;
                setDetectedMarkerId(targetMarker.id);
                setIsMarkerDetected(true);
              }
              lastMarkerId = targetMarker.id;
              markerScanCorners = targetMarker.corners;
              lastMarkerSeenTimeRef.current = frameTime;
              smoothedCornersRef.current = filtered;
            } else if (frameTime - lastMarkerSeenTimeRef.current > markerGracePeriod && previous) {
              fingerMatches.length = 0;
              setIsMarkerDetected(false);
              smoothedCornersRef.current = null;
              setLockedFingersCount(0);
              lastHits = 0;
              markerEpoch++;
            }
            markerMs = markerMs ? markerMs * 0.8 + (performance.now() - started) * 0.2 : performance.now() - started;
          }

          // -------------------------------------------------------------
          // 2. RUN MEDIAPIPE TO TRACK FRETTING FINGERTIPS
          // -------------------------------------------------------------
          const corners = smoothedCornersRef.current;
          const marker = corners && (anchors || draft) ? quadMapping(corners) : null;
          if (frameCorners && corners && handDue) {
            const started = performance.now();
            lastHandScan = started;
            const epoch = markerEpoch;
            const samplePose = board ? quadMapping(corners) : approximateBoard(corners);
            const end = fretPosition(Math.max(5, ...targets.map((target) => target.fret)));
            const projected = [[0, 0], [1, 0], [0, end], [1, end]].flatMap(([x, y]) => {
              const local = board?.project(x, y);
              const point = board ? local && samplePose?.project(local.x, local.y) : samplePose?.project(x, y);
              return point ? [point] : [];
            });
            const crop = started < fullFrameUntil ? null : frettingHandCrop(projected, W, H, previousHandCrop);
            previousHandCrop = crop;
            const region = crop ?? { x: 0, y: 0, width: W, height: H };
            function toBoard(point: Point) {
              const local = samplePose?.unproject({ x: point.x * W, y: point.y * H });
              if (!local) return null;
              return board ? board.unproject(local) : local;
            }
            const accept = (results: HandSample) => {
              const elapsed = performance.now() - started;
              handMs = handMs ? handMs * 0.8 + elapsed * 0.2 : elapsed;
              if (cancelled || epoch !== markerEpoch || elapsed > handGracePeriod) return;
              const cameraHands = results.landmarks.map((hand) => hand.map((point) => ({
                x: (region.x + point.x * region.width) / W,
                y: (region.y + point.y * region.height) / H,
              })));
              const hand = chooseFrettingHand(cameraHands, results.handednesses.map((categories) => categories[0]),
                isRightHandedPlayer ? "Left" : "Right", (point) => {
                  const local = toBoard(point);
                  return local ? Math.max(0, -local.x, local.x - 1) + 2 * Math.max(0, -local.y, local.y - end)
                    : Infinity;
                }, swapHandLabels);
              // Reacquire if the crop clips a fingertip, not just the palm.
              if (crop && (!hand || ![0, 5, 9, 13, 17, 8, 12, 16, 20].every((index) => {
                const p = hand[index];
                return p && p.x * W > region.x + 6 && p.x * W < region.x + region.width - 6
                  && p.y * H > region.y + 6 && p.y * H < region.y + region.height - 6;
              }))) fullFrameUntil = performance.now() + 420;
              if (hand) pendingHand.sample = { epoch, time: started, hand, boardHand: hand.map(toBoard) };
            };
            if (engine) {
              engine.busy = true;
              engine.receive = accept;
              engine.deadline = window.setTimeout(engine.fallback, 1500);
              const width = Math.min(768, region.width);
              void createImageBitmap(video, region.x, region.y, region.width, region.height, {
                resizeWidth: width, resizeHeight: Math.max(1, Math.round(region.height * width / region.width)),
              }).then((frame) => {
                if (cancelled || handWorkerRef.current !== engine) {
                  frame.close();
                  engine.busy = false;
                  engine.receive = undefined;
                  return;
                }
                try {
                  engine.worker.postMessage({ frame, time: started }, [frame]);
                } catch {
                  frame.close();
                  engine.fallback();
                }
              }, () => {
                if (!cancelled) engine.fallback();
              });
            } else if (landmarker) {
              try {
                if (crop) {
                  handCanvas ??= document.createElement("canvas");
                  if (handCanvas.width !== crop.width) handCanvas.width = crop.width;
                  if (handCanvas.height !== crop.height) handCanvas.height = crop.height;
                  handCanvas.getContext("2d")?.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
                }
                accept(landmarker.detectForVideo(crop && handCanvas ? handCanvas : video, started));
                handScanInterval = Math.max(55, Math.min(140, (performance.now() - started) * 3));
              } catch {
                landmarkerRef.current = null;
                landmarker.close();
                lastHandSeen = -Infinity;
                setModelStatus("error");
              }
            }
          }

          const handSample = pendingHand.sample;
          pendingHand.sample = null;
          const sampledHand = Boolean(handSample && corners && handSample.epoch === markerEpoch && frameTime - handSample.time <= handGracePeriod);
          if (sampledHand && handSample) {
            lastHandSeen = handSample.time;
            frettingLandmarksRef.current = handSample.hand;
            positionMatches = matchFretTargets(handSample.boardHand, targets, fingerMatches);
          }
          const currentFretting = corners && !draft && frameTime - lastHandSeen <= handGracePeriod ? frettingLandmarksRef.current : null;
          if (showTrackingCheck && frameTime - timingAt >= 750) {
            timingAt = frameTime;
            setTrackingTiming(`Marker ${markerMs.toFixed(0)} ms · Hand ${handMs ? `${handMs.toFixed(0)} ms` : "—"}${engine ? " · Worker" : ""}`);
          }
          if (lastHandVisible !== Boolean(currentFretting)) {
            lastHandVisible = Boolean(currentFretting);
            setHandVisible(lastHandVisible);
          }

          // -------------------------------------------------------------
          // 3. IF ARUCO DETECTED: PROJECT ONLY THE CHORD TARGET DOTS!
          // -------------------------------------------------------------
          if (corners && corners.length === 4) {
            ctx.save();
            const estimated = !board && !draft ? approximateBoard(corners) : null;
            function project(string: number, fret: number) {
              const point = board && board.project(string, fret);
              return point ? marker?.project(point.x, point.y) : estimated?.project(string, fret);
            }

            // 4 Corners of the ArUco marker:
            // c0 = Top-Left, c1 = Top-Right, c2 = Bottom-Right, c3 = Bottom-Left
            const c0 = corners[0];
            const c1 = corners[1];
            const c2 = corners[2];
            const c3 = corners[3];

            // Draw subtle corner indicator on the ArUco marker (verifying tracking lock)
            ctx.beginPath();
            ctx.moveTo(c0.x, c0.y);
            ctx.lineTo(c1.x, c1.y);
            ctx.lineTo(c2.x, c2.y);
            ctx.lineTo(c3.x, c3.y);
            ctx.closePath();
            ctx.strokeStyle = "rgba(16, 185, 129, 0.75)";
            ctx.lineWidth = 2;
            ctx.stroke();

            if (draft && marker) {
              if (board && !marking) {
                ctx.strokeStyle = "rgba(216, 199, 255, 0.85)";
                ctx.lineWidth = 2;
                const drawLine = (start?: Point | null, end?: Point | null) => {
                  if (!start || !end) return;
                  ctx.beginPath();
                  ctx.moveTo(start.x, start.y);
                  ctx.lineTo(end.x, end.y);
                  ctx.stroke();
                };
                for (let string = 0; string < 6; string++) drawLine(project(string / 5, 0), project(string / 5, fretPosition(referenceFret)));
                for (let fret = 0; fret <= referenceFret; fret++) drawLine(project(0, fretPosition(fret)), project(1, fretPosition(fret)));
              }
              draft.forEach((anchor, index) => {
                const point = marker.project(anchor.x, anchor.y);
                if (!point) return;
                ctx.fillStyle = "#f3b65b";
                ctx.beginPath();
                ctx.arc(point.x, point.y, 9, 0, 2 * Math.PI);
                ctx.fill();
                ctx.font = "bold 11px sans-serif";
                ctx.fillStyle = "#1b1719";
                ctx.fillText(String(index + 1), point.x - 3, point.y + 4);
              });
              ctx.restore();
              return;
            }

            if (!currentChord || !canProjectShape) {
              ctx.restore();
              return;
            }

            let hitsCount = 0;
            const debugPoints: { tip: Point; pad: Point | null }[] = [];

            currentChord.frets.forEach((fretVal, stringIdx) => {
              const fingerNum = currentChord.fingers[stringIdx];
              const mapped = project(stringIdx / 5, typeof fretVal === "number" && fretVal > 0
                ? fretCenter(fretVal + capo) : capo ? fretPosition(capo) : -0.08);
              if (!mapped) return;

              if (fretVal === "X") {
                // Muted String Red Marker at Nut
                const mX = mapped.x;
                const mY = mapped.y;
                ctx.font = "bold 15px sans-serif";
                ctx.fillStyle = "#ef4444";
                ctx.textAlign = "center";
                ctx.fillText("✕", mX, mY + 5);
                ctx.textAlign = "left";
              } else if (fretVal === 0) {
                // Open strings are shown in a separate color from confirmed targets.
                const oX = mapped.x;
                const oY = mapped.y;
                ctx.beginPath();
                ctx.arc(oX, oY, 7, 0, 2 * Math.PI);
                ctx.strokeStyle = "#67e8f9";
                ctx.lineWidth = 2.2;
                ctx.stroke();
              } else if (typeof fretVal === "number" && fretVal > 0) {
                const { x: dotX, y: dotY } = mapped;
                const target = targets.find((item) => item.string === stringIdx);
                const previous = fingerMatches[stringIdx];
                const chosenFinger = positionMatches.get(stringIdx) ?? previous?.finger ?? fingerNum;
                const tipIndex = chosenFinger ? fingertips[chosenFinger] : 0;
                const tip = chosenFinger ? currentFretting?.[tipIndex] : null;
                if (tip && showTrackingCheck) {
                  const joint = currentFretting?.[tipIndex - 1];
                  const pad = joint ? fingerPad(tip, joint) : null;
                  debugPoints.push({ tip: { x: tip.x * W, y: tip.y * H }, pad: pad ? { x: pad.x * W, y: pad.y * H } : null });
                }
                if (sampledHand && handSample && target) {
                  let matched = positionMatches.get(stringIdx);
                  let moved = false;
                  let hidden = false;
                  if (previous?.confirmed) {
                    const hand = handSample.boardHand;
                    const assignedElsewhere = !target.barre && matched !== previous.finger && Array.from(positionMatches.values()).includes(previous.finger);
                    const reliable = reliableHands[stringIdx];
                    hidden = Boolean(matched === undefined && !assignedElsewhere && reliable
                      && partiallyHiddenFret(hand, reliable, target, previous.finger));
                    if (!hidden && matched === undefined) {
                      moved = assignedElsewhere || clearlyMovedFromFret(hand, target, previous.finger);
                      if (!moved && retainedFretPosition(hand, target, previous.finger)) matched = previous.finger;
                    }
                  }
                  obscuredTargets[stringIdx] = hidden;
                  // A hidden tip can retain a match briefly. Only a fresh measurement renews it.
                  if (!hidden) fingerMatches[stringIdx] = updateFretFeedback(previous, matched, frameTime, moved);
                  if (positionMatches.has(stringIdx)) reliableHands[stringIdx] = handSample.boardHand;
                }
                const feedback = fretFeedbackState(fingerMatches[stringIdx], frameTime, obscuredTargets[stringIdx] || !currentFretting);
                const isHit = feedback === "matched";
                if (isHit) hitsCount++;

                const color = isHit ? matchColor : feedback === "uncertain" ? "#a1a1aa" : fingerColors[(fingerNum || 1) - 1].color;

                if (showTrackingCheck && target) {
                  const { left, right, near, far } = fretContactArea(target);
                  const a = project(left, near), b = project(right, near), c = project(right, far), d = project(left, far);
                  if (a && b && c && d) {
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(b.x, b.y);
                    ctx.lineTo(c.x, c.y);
                    ctx.lineTo(d.x, d.y);
                    ctx.closePath();
                    ctx.fillStyle = color + "35";
                    ctx.fill();
                  }
                }

                // Outer Glowing Halo ON THE FRET
                ctx.beginPath();
                ctx.arc(dotX, dotY, 16, 0, 2 * Math.PI);
                ctx.fillStyle = `${color}38`;
                ctx.fill();

                // Solid Glowing Target Orb ON THE STRING
                ctx.beginPath();
                ctx.arc(dotX, dotY, 10.5, 0, 2 * Math.PI);
                ctx.fillStyle = color;
                ctx.fill();

                // Finger Label (F1, F2, F3 or ✓ when pressed!)
                ctx.font = "bold 11px Inter, sans-serif";
                ctx.fillStyle = "#ffffff";
                ctx.textAlign = "center";
                ctx.fillText(isHit ? "✓" : `F${fingerNum}`, dotX, dotY + 4);
                ctx.textAlign = "left";
              }
            });

            for (const { tip, pad } of debugPoints) {
              ctx.strokeStyle = "#67e8f9";
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(tip.x, tip.y, 7, 0, Math.PI * 2);
              ctx.stroke();
              if (pad) {
                ctx.fillStyle = "#fcd34d";
                ctx.fillRect(pad.x - 2.5, pad.y - 2.5, 5, 5);
              }
            }
            if (lastHits !== hitsCount) {
              lastHits = hitsCount;
              setLockedFingersCount(hitsCount);
            }
            ctx.restore();
          }
        }
      }

    }

    scheduleFrame();

    return () => {
      cancelled = true;
      if (frameCallback) source.cancelVideoFrameCallback(frameId);
      else cancelAnimationFrame(frameId);
    };
  }, [
    cameraStatus,
    nutOffsetRatio,
    fretSpacingRatio,
    neckWidthRatio,
    invertNeckDirection,
    isRightHandedPlayer,
    swapHandLabels,
    anchors,
    draft,
    marking,
    referenceFret,
  ]);


  const selectChord = useCallback((index: number) => {
    if (index === currentChordIndex || !progression[index]) return;
    if (currentPlaybackMode !== "click") stopClick();
    setLockedFingersCount(0);
    setCurrentChordIndex(index);
  }, [currentPlaybackMode, currentChordIndex, progression, stopClick]);

  function resetPractice(tempo: number) {
    click.stop();
    setCurrentChordIndex(0);
    setLockedFingersCount(0);
    setBpmText(String(tempo));
    setLoopSection(false);
    setPlaybackMode(null);
    setLastSongPlayback(null);
    setAutomatic(null);
    setSpeed(100);
    setTapTimes([]);
  }

  function chooseSong(index: number) {
    setSongIndex(index);
    setChosenSong(undefined);
    setFreeMode(false);
    resetPractice(songTempo(songs[index]));
  }

  function practiceShape(shape: PracticeShape) {
    if (song || queueMode) resetPractice(100);
    if (song || queueMode || shape.symbol !== freeChord.symbol || shape.variation !== freeChord.variation) {
      setFreeMode(true);
      setFreeChord(shape);
      setQueueMode(false);
      setLockedFingersCount(0);
    }
    setToolDialog(null);
  }

  async function openSongChooser() {
    setToolDialog("songs");
    setLibraryError(false);
    try {
      setLibrary(await workspaceRequest<RehearsalSong[]>("/api/songs", "Could not load the repertoire."));
    } catch {
      setLibraryError(true);
    }
  }

  const durations = song ? songBeats[song.id] : undefined;
  const sessionBars = song ? songBars[song.id] : undefined;
  const savedBars = Object.fromEntries(practiceSections.flatMap((_, index) => {
    const timing = sessionBars?.[index] ?? bandBars?.[index];
    return timing ? [[index, timing]] : [];
  })) as Record<number, BarTiming>;
  const barTiming = step && savedBars[step.section];
  const upcomingChords: number[] = [];
  let previewIndex = currentChordIndex;
  while (upcomingChords.length < 3) {
    const following = rehearsalNeighbor(previewIndex, 1, progression.length, loopRange);
    if (following === undefined || following === currentChordIndex) break;
    previewIndex = following;
    const chordSection = progression[following].section;
    const timing = currentPlaybackMode === "click" ? undefined : savedBars[chordSection];
    const offset = following - (sections[chordSection]?.start ?? 0);
    if (timing && timing.starts[offset] === (timing.starts[offset + 1] ?? timing.length)) continue;
    upcomingChords.push(following);
  }
  const timingReady = !song || Boolean(section && progression.slice(section.start, sectionEnd + 1)
    .every((_, offset) => {
      const duration = durations?.[section.start + offset] ?? 0;
      return duration >= 0.5 && duration <= 32 && Number.isInteger(duration * 2);
    }));

  function startClick(mode: PlaybackMode) {
    const loop = mode === "section" && loopSection;
    if ((mode === "song" || mode === "section") && barTiming && section) {
      const timedSections = mode === "song"
        ? sections.map(({ start }, index) => ({ start, timing: savedBars[index] }))
        : [{ start: section.start, timing: barTiming }];
      const first = timedSections[0].start;
      let previous = first;
      setPlaybackMode(mode);
      setCurrentChordIndex(first);
      setLockedFingersCount(0);
      void click.start(practiceBpm, countInBars, (beat, index) => {
        const { start, timing } = timedSections[index];
        const next = start + chordAtPracticeBeat(timing.starts, beat);
        if (next === previous) return;
        previous = next;
        setCurrentChordIndex(next);
        setLockedFingersCount(0);
      }, { sections: timedSections.map(({ timing }) => clickSection(timing)), loop });
      return;
    }
    if (mode === "section" && !timingReady) {
      setAutomatic(true);
      setToolDialog("tempo");
      return;
    }
    setPlaybackMode(mode);
    const end = song ? sectionEnd : progression.length - 1;
    const range = loop && section ? { start: section.start, end: sectionEnd }
      : mode === "queue" ? loopRange : undefined;
    let index = mode === "section" && section ? section.start : currentChordIndex;
    function beatsAt(position: number) { return song ? durations?.[position] ?? 1 : beatsPerChord; }
    let nextBeat = beatsAt(index);
    if (index !== currentChordIndex) {
      setCurrentChordIndex(index);
      setLockedFingersCount(0);
    }
    void click.start(practiceBpm, countInBars, (beat) => {
      if (mode === "click" || beat < nextBeat) return;
      while (beat >= nextBeat) {
        const next = rehearsalNeighbor(index, 1, end + 1, range);
        if (next === undefined) { click.stop(); return; }
        index = next;
        nextBeat += beatsAt(index);
      }
      setCurrentChordIndex(index);
      setLockedFingersCount(0);
    }, barTiming ? { sections: [{ ...clickSection(barTiming), length: undefined }] } : undefined);
  }

  function toggleClick(mode = currentPlaybackMode) {
    if (mode === "song" || mode === "section") setLastSongPlayback(mode);
    if (click.status !== "idle" && playbackMode === mode) {
      void click.togglePause();
    } else {
      click.stop();
      startClick(mode);
    }
  }

  function restartClick() {
    click.stop();
    setCurrentChordIndex(song && restartMode !== "song" ? section?.start ?? 0 : 0);
    setLockedFingersCount(0);
    if (lastSongPlayback) setPlaybackMode(lastSongPlayback);
    const playButton = song && restartMode !== "song" ? sectionPlayButtonRef : playButtonRef;
    playButton.current?.focus();
  }

  function playbackLabel(mode: PlaybackMode, label: string) {
    if (playbackMode !== mode || click.status === "idle") return label;
    return click.status === "playing" ? "Pause" : "Resume";
  }

  const sectionPlayLabel = playbackLabel("section", "Play Section");

  function tapTempo() {
    const now = performance.now();
    const history = now - (tapTimes.at(-1) ?? -Infinity) < 2000 ? [...tapTimes.slice(-4), now] : [now];
    setTapTimes(history);
    if (history.length < 2) return;
    click.stop();
    setSpeed(100);
    setBpmText(String(Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(60000 * (history.length - 1) / (now - history[0]))))));
  }

  const navigateWithKeys = useEffectEvent((event: KeyboardEvent) => {
    if (draft || toolDialog || document.querySelector("dialog[open]") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true]"))) return;
    if (event.code === "Space" && step && !(event.target instanceof HTMLElement && event.target.closest("button, a, summary, [role=button]"))) {
      event.preventDefault();
      if (!event.repeat) toggleClick();
      return;
    }
    const index = event.key === "ArrowLeft" ? previousIndex : event.key === "ArrowRight" ? nextIndex : undefined;
    if (index !== undefined) {
      event.preventDefault();
      selectChord(index);
    }
  });

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => navigateWithKeys(event);
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, []);


  function resetTrackingFeedback() {
    smoothedCornersRef.current = null;
    lastMarkerSeenTimeRef.current = 0;
    frettingLandmarksRef.current = null;
    setIsMarkerDetected(false);
    setDetectedMarkerId(null);
    setLockedFingersCount(0);
  }

  function saveProfiles(profiles: GuitarCalibration[], selected: string, errorMessage = "This browser couldn’t save the profile. Check your storage settings and try again.") {
    try {
      localStorage.setItem(calibrationStorageKey, JSON.stringify({ profiles, selected }));
    } catch {
      setCalibrationError(errorMessage);
      return false;
    }
    setCalibrations({ profiles, selected });
    setCalibrationError("");
    resetTrackingFeedback();
    return true;
  }

  function deleteActiveProfile() {
    if (!activeCalibration || draft) return;
    const remaining = calibrations.profiles.filter(({ id }) => id !== activeCalibration.id);
    if (saveProfiles(remaining, "", "This browser couldn’t delete the profile. Try again.")) setToolDialog("settings");
  }

  function startCalibration() {
    if (cameraStatus !== "ready") return;
    click.stop();
    setCalibrationError("");
    setGuitarName("");
    setSnapshot(null);
    setDraftFret(calibrationFret);
    setReviewingSaved(false);
    setDraft([]);
    resetTrackingFeedback();
  }

  function freezeCalibration() {
    const video = videoRef.current;
    const reference = smoothedCornersRef.current;
    const detector = arucoDetectorRef.current;
    if (!video?.videoWidth || !detector || !reference || detectedMarkerId !== TARGET_MARKER_ID
      || performance.now() - lastMarkerSeenTimeRef.current > 180) {
      setCalibrationError("Hold marker #0 steady in view before freezing the frame.");
      return;
    }
    const frame = document.createElement("canvas");
    frame.width = video.videoWidth;
    frame.height = video.videoHeight;
    const context = frame.getContext("2d");
    if (!context) return;
    context.drawImage(video, 0, 0);
    const { x, y, width, height } = markerCrop(reference, frame.width, frame.height);
    const marker = detector.detect(context.getImageData(x, y, width, height)).find(({ id }) => id === TARGET_MARKER_ID);
    const corners = marker?.corners.map((point) => ({ x: point.x + x, y: point.y + y }));
    if (!corners || !quadMapping(corners) || corners.some((point, index) =>
      Math.hypot(point.x - reference[index].x, point.y - reference[index].y) > Math.max(5, frame.width * 0.008))) {
      setCalibrationError("The marker moved or blurred. Hold the guitar steady and try again.");
      return;
    }
    setCalibrationError("");
    setSnapshot({ image: frame.toDataURL("image/jpeg", 0.9), corners, width: frame.width, height: frame.height });
    setKeyboardCursor(null);
  }

  function captureAnchor(event: MouseEvent<HTMLButtonElement>) {
    if (!draft || !snapshot || draft.length >= calibrationSteps.length) return;
    const surface = previewRef.current;
    if (!surface) return;
    const bounds = surface.getBoundingClientRect();
    const point = event.detail === 0
      ? keyboardCursor ?? { x: snapshot.width / 2, y: snapshot.height / 2 }
      : videoPoint(event.clientX - bounds.left - surface.clientLeft, event.clientY - bounds.top - surface.clientTop,
        surface.clientWidth, surface.clientHeight, snapshot.width, snapshot.height);
    const anchor = point && quadMapping(snapshot.corners)?.unproject(point);
    if (!anchor) {
      setCalibrationError("Select the string on the live camera image.");
      return;
    }
    const next = [...draft, anchor];
    if (next.length === calibrationSteps.length && !calibratedFretboard(next, calibrationFret)) {
      setCalibrationError("The points don’t line up with the nut, third fret, and fifth fret. Undo a point or retake the frame.");
      return;
    }
    setCalibrationError("");
    setDraft(next);
    if (next.length === calibrationSteps.length) setSnapshot(null);
  }

  function saveCalibration() {
    const name = guitarName.trim();
    if (!draft || marking || !name || !calibratedFretboard(draft, draftFret)) return;
    const previous = calibrations.profiles.find((profile) => profile.name.toLowerCase() === name.toLowerCase());
    const profile = { id: previous?.id ?? crypto.randomUUID(), name, anchors: draft, referenceFret: draftFret };
    if (saveProfiles([...calibrations.profiles.filter(({ id }) => id !== profile.id), profile], profile.id)) {
      setDraft(null);
      setSnapshot(null);
    }
  }

  function startCamera() {
    setSnapshot(null);
    if (marking) setDraft([]);
    resetTrackingFeedback();
    setCameraError("");
    setActualFacing(undefined);
    setCameraStatus("starting");
    setModelStatus("loading");
    setDetectorReady(false);
    setCameraEnabled(true);
    setCameraAttempt((value) => value + 1);
  }

  function stopCamera() {
    setSnapshot(null);
    if (marking) setDraft([]);
    resetTrackingFeedback();
    setCameraEnabled(false);
    setCameraStatus("off");
  }

  function switchCamera() {
    setCameraFacing((facing) => facing === "user" ? "environment" : "user");
    if (cameraEnabled) startCamera();
  }

  function retryTracking() {
    resetTrackingFeedback();
    setDetectorReady(false);
    setModelStatus("loading");
    setModelAttempt((value) => value + 1);
  }

  const preferredCamera = cameraFacing === "user" ? "Front camera preferred" : "Rear camera preferred";
  const activeCamera = actualFacing === "environment" ? "Rear camera in use" : actualFacing === "user" ? "Front camera in use" : "Ready to track your fretting hand.";
  const markerStatus = isMarkerDetected ? "Marker Locked"
    : detectorReady ? "Marker Out Of View"
      : modelStatus === "error" ? "Marker tracking unavailable" : "Starting tracking…";
  const pointLabel = calibrationSteps[draft?.length ?? 0];
  const handStatus = modelStatus === "ready" ? "Hand Tracking Ready"
    : modelStatus === "error" ? "Hand Tracking Unavailable" : "Loading Hand Tracking";

  const practiceSettings = toolDialog === "tempo" && (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm">Base BPM
          <input type="number" inputMode="numeric" min={MIN_BPM} max={MAX_BPM} className="workspace-input"
            value={bpmText} onChange={(event) => { click.stop(); setBpmText(event.target.value); }} onBlur={() => setBpmText(String(bpm))} />
        </label>
        <label className="grid gap-1 text-sm">Practice Speed
          <select className="workspace-input" value={speed} onChange={(event) => { click.stop(); setSpeed(Number(event.target.value)); }}>
            {[50, 60, 70, 75, 80, 90, 100].map((value) => <option key={value} value={value}>{value}%</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="workspace-secondary" onClick={tapTempo}>Tap Tempo</button>
        {song && step && <button type="button" className="workspace-secondary" onClick={() => { click.stop(); setToolDialog("bars"); }}>Session Bar Timing</button>}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex flex-wrap items-center gap-2 max-md:gap-1">Count-In
          <select className="workspace-input w-auto" value={countInBars} onChange={(event) => { click.stop(); setCountInBars(Number(event.target.value)); }}>
            <option value={0}>Off</option>
            {Array.from({ length: 8 }, (_, index) => <option key={index} value={index + 1}>{index + 1} {index === 0 ? "Bar" : "Bars"}</option>)}
          </select>
        </label>
        {song && section && <label className="flex items-center gap-2"><input type="checkbox" checked={loopSection} onChange={(event) => { click.stop(); setPlaybackMode(null); setLoopSection(event.target.checked); }} /> Loop Section</label>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={automatic} onChange={(event) => { click.stop(); setPlaybackMode(null); setAutomatic(event.target.checked); }} /> Auto Advance</label>
      </div>
      {automatic && (barTiming ? (
        <p className="text-sm text-brand-200">Bar Timing · {barTiming.meter} · {Math.floor(barTiming.length / practiceMeters[barTiming.meter])} bars
          {barTiming.length % practiceMeters[barTiming.meter] > 0 && ` + ${barTiming.length % practiceMeters[barTiming.meter]} beats`}
        </p>
      ) : song && section ? (
        <div className="space-y-2">
          <p className="text-sm text-zinc-300">Enter the beats for each chord in {section.label}.</p>
          <div className="max-h-56 space-y-1 overflow-auto">
            {progression.slice(section.start, sectionEnd + 1).map(({ symbol }, offset) => {
              const index = section.start + offset;
              return <label key={index} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 px-2 py-1 text-sm">
                <span>{index + 1}. {symbol}</span>
                <input aria-label={"Beats For Chord " + (index + 1)} type="number" min={0.5} max={32} step={0.5} inputMode="decimal" className="workspace-input w-24" placeholder="Beats" value={durations?.[index] || ""}
                  onChange={(event) => {
                    click.stop();
                    const value = event.currentTarget.valueAsNumber;
                    setSongBeats((current) => ({ ...current, [song.id]: { ...current[song.id], [index]: value } }));
                  }} />
              </label>;
            })}
          </div>
          {!timingReady && <p className="text-xs text-amber-200">Set every chord in this section to 0.5–32 beats in half-beat steps.</p>}
        </div>
      ) : <label className="grid gap-1 text-sm">Beats Per Chord
        <select className="workspace-input" value={beatsPerChord} onChange={(event) => { click.stop(); setBeatsPerChord(Number(event.target.value)); }}>
          {Array.from({ length: 16 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
      </label>)}
    </div>
  );

  return (
    <div data-rehearsal-workspace className={styles.room}>
      <header className={expanded ? "hidden" : styles.roomHeader}>
        <div className="min-w-0">
          <p className={styles.kicker}>GigSpot / Rehearsal Studio</p>
          <h1>{song?.title ?? "AR Practice"}</h1>
          {setlist && !chosenSong && !freeMode && <p className="ar-rehearsal-set-context">{setlist.gigTitle} · {setlist.name} · Song {songIndex + 1} of {songs.length}</p>}
          {song && <p className="ar-rehearsal-desktop-meta">{[song.artist, arrangement?.key && `${arrangement.key.label} ${arrangement.key.value}`, (song.tempo ?? song.originalTempo) && `${song.tempo ?? song.originalTempo} BPM`].filter(Boolean).join(" · ") || "Song Rehearsal"}</p>}
          {song && <div className="ar-rehearsal-mobile-meta hidden"><span>{song.artist || "Song rehearsal"}</span><div>{arrangement?.key && <span>{arrangement.key.label} <b>{arrangement.key.value}</b></span>}{(song.tempo ?? song.originalTempo) ? <span><b>{song.tempo ?? song.originalTempo}</b> BPM</span> : null}</div></div>}
        </div>
        {setlist && !chosenSong && !freeMode && songs.length > 1 && (
          <label className="block w-full space-y-1 text-sm sm:w-64">
            <span>Setlist Song</span>
            <select className="workspace-input" value={songIndex} onChange={(event) => chooseSong(Number(event.target.value))}>
              {songs.map((item, index) => <option key={item.id} value={index}>{index + 1}. {item.title}</option>)}
            </select>
          </label>
        )}
      </header>

      <div className={styles.layout}>
        <section ref={practiceRef} data-rehearsal-screen={screenMode} data-calibrating={draft !== null} data-controls-hidden={controlsHidden}
          onPointerDownCapture={canAutoHide && !controlsHidden ? restartControlsTimer : undefined}
          onPointerMove={canAutoHide ? (event) => {
            if (event.pointerType === "mouse" && !(event.target instanceof Element && event.target.closest("[data-practice-quick-controls]"))) revealControls();
          } : undefined}
          className={`rehearsal-practice workspace-panel ${styles.console}`} aria-label="Fretboard Practice">
          <div className={styles.consoleHeader} hidden={controlsHidden}>
            <div className={styles.cameraMeta}>
            <p role="status" title={isMarkerDetected ? `Marker ${detectedMarkerId}` : undefined}
              className={`${styles.status} ${cameraStatus === "ready" && isMarkerDetected ? "text-emerald-300" : "text-zinc-300"}`}>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
              <span className="truncate">{cameraStatus === "ready" ? markerStatus : "Camera Preview"}</span>
            </p>
            {activeCalibration && !draft && <span title={activeCalibration.name} className="rounded-full border border-brand-400/25 px-2.5 py-1.5 text-xs text-brand-100">Fretboard Profile Active</span>}
            {cameraStatus === "ready" && <span role="status" className="text-xs text-zinc-300">Camera Ready · {handStatus}</span>}
            </div>
            <div className={styles.tools} role="group" aria-label="Practice Tools">
              <button type="button" className="workspace-secondary px-3" onClick={() => setToolDialog("settings")}>
                <Settings aria-hidden="true" className="size-4" /> Setup
              </button>
              <button type="button" className="workspace-secondary px-3" disabled={Boolean(draft)} onClick={() => void openSongChooser()}>Choose a song</button>
              {expanded && !song && <button type="button" className="workspace-secondary px-3" aria-haspopup="dialog"
                disabled={Boolean(draft)} onClick={() => setToolDialog("library")}>Chord Library</button>}
                <RehearsalTuner compact cameraActive={cameraStatus === "ready"} onOpen={click.stop} />
              {song && <button type="button" className="workspace-secondary px-3" aria-haspopup="dialog" onClick={() => setToolDialog("notes")}>
                <NotebookPen aria-hidden="true" className="size-4" /> Rehearsal notes
              </button>}
              <button type="button" className="workspace-secondary px-3" onClick={() => void toggleScreen()}>
                {expanded ? <Minimize aria-hidden="true" className="size-4" /> : <Maximize aria-hidden="true" className="size-4" />}
                {expanded ? "Exit full screen" : "Full screen"}
              </button>
            </div>
          </div>
          {expanded && !controlsHidden && <p className={styles.rotateHint}>Turn your phone sideways for a wider camera view.</p>}
          {showTrackingCheck && !draft && (
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-zinc-300">
              <p>Shaded fret areas · Cyan fingertips · Gold pads</p>
              <span className="w-56 max-w-full truncate tabular-nums text-zinc-400 sm:text-right">{trackingTiming || "Waiting for camera"}</span>
            </div>
          )}
          {draft && (
            <section className="shrink-0 space-y-2 rounded-xl border border-brand-400/30 bg-brand-400/8 p-3 text-sm" aria-label="Guided Calibration">
              {marking ? (
                <p role="status">{snapshot ? <><strong>Point {draft.length + 1} of {calibrationSteps.length}</strong> · Tap {pointLabel} on the frozen frame.</>
                  : "Keep the marker, nut, third fret, and fifth fret in view. Freeze when the strings look sharp."}</p>
              ) : (
                <p role="status">Tilt the neck slightly and check that the guides follow the strings.</p>
              )}
              <div className="flex flex-wrap items-center gap-2 max-md:gap-1">
                {marking && !snapshot && <button type="button" className="workspace-primary disabled:opacity-50"
                  disabled={cameraStatus !== "ready" || !isMarkerDetected || detectedMarkerId !== TARGET_MARKER_ID} onClick={freezeCalibration}>Freeze Frame</button>}
                {!marking && <>
                  <input aria-label="Guitar Name" placeholder="Guitar name" maxLength={48} className="workspace-input sm:w-52" value={guitarName} onChange={(event) => setGuitarName(event.target.value)} />
                  <button type="button" className="workspace-primary w-auto" disabled={!guitarName.trim()} onClick={saveCalibration}>Save Guitar Profile</button>
                </>}
                <button type="button" className="workspace-secondary" onClick={() => {
                  setDraft([]); setSnapshot(null); setDraftFret(calibrationFret); setReviewingSaved(false);
                  setCalibrationError("");
                }}>Retake</button>
                {snapshot && <button type="button" className="workspace-secondary" disabled={!draft.length}
                  onClick={() => {
                    setDraft(draft.slice(0, -1));
                    setCalibrationError("");
                  }}>Undo Point</button>}
                <button type="button" className="workspace-secondary" onClick={() => {
                  setSnapshot(null);
                  setDraft(null);
                  setCalibrationError("");
                }}>Cancel</button>
              </div>
              {calibrationError && <p role="alert" className="text-amber-200">{calibrationError}</p>}
            </section>
          )}
          <div ref={previewRef}
            onClick={controlsHidden ? (event) => {
              if (!(event.target instanceof Element && event.target.closest("[data-practice-quick-controls]"))) revealControls();
            } : undefined}
            className="rehearsal-viewport relative isolate aspect-[4/3] min-h-56 overflow-hidden rounded-xl border border-white/10 bg-[#0b0a0e] sm:aspect-video">
            <video ref={videoRef} autoPlay playsInline muted aria-label="Guitar Camera Preview" className="absolute inset-0 size-full object-contain" />
            <canvas ref={canvasRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 size-full object-contain ${cameraStatus === "ready" ? "" : "invisible"}`} />
            {cameraStatus === "ready" && canProjectShape && isMarkerDetected && modelStatus === "ready" && !draft && !handVisible && (
              <p className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/75 px-2.5 py-1 text-xs text-zinc-100">Fretting Hand Hidden</p>
            )}
            {snapshot && marking && cameraStatus === "ready" && (
              <>
                {/* Local camera snapshot. It is discarded when calibration ends. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={snapshot.image} alt="Frozen Camera Frame" className="absolute inset-0 size-full object-contain" />
                <svg aria-hidden="true" viewBox={`0 0 ${snapshot.width} ${snapshot.height}`} className="pointer-events-none absolute inset-0 size-full">
                  {(draft ?? []).map((anchor, index) => {
                    const point = quadMapping(snapshot.corners)?.project(anchor.x, anchor.y);
                    return point && <circle key={index} cx={point.x} cy={point.y} r={7} fill="#f3b65b" stroke="#3b2b23" strokeWidth={2} />;
                  })}
                </svg>
                {keyboardCursor && <svg aria-hidden="true" viewBox={`0 0 ${snapshot.width} ${snapshot.height}`} className="pointer-events-none absolute inset-0 size-full">
                  <circle cx={keyboardCursor.x} cy={keyboardCursor.y} r={8} fill="none" stroke="#22d3ee" strokeWidth={2} />
                </svg>}
                <button type="button" aria-label={`Mark ${pointLabel}. Use arrow keys to move the cursor and Enter to mark.`}
                  className="absolute inset-0 touch-manipulation cursor-crosshair" onClick={captureAnchor}
                  onFocus={() => setKeyboardCursor((point) => point ?? { x: snapshot.width / 2, y: snapshot.height / 2 })}
                  onKeyDown={(event) => {
                    const shift = event.shiftKey ? 12 : 2;
                    const x = event.key === "ArrowLeft" ? -shift : event.key === "ArrowRight" ? shift : 0;
                    const y = event.key === "ArrowUp" ? -shift : event.key === "ArrowDown" ? shift : 0;
                    if (!x && !y) return;
                    event.preventDefault();
                    setKeyboardCursor((point) => ({
                      x: Math.max(0, Math.min(snapshot.width, (point?.x ?? snapshot.width / 2) + x)),
                      y: Math.max(0, Math.min(snapshot.height, (point?.y ?? snapshot.height / 2) + y)),
                    }));
                  }} />
              </>
            )}
            {cameraStatus !== "ready" && (
              <div className={styles.cameraIdle}>
                <div aria-hidden="true" className={styles.framing} />
                <div className={styles.cameraMessage}>
                  <span className={styles.cameraGlyph}><CameraOff aria-hidden="true" className="size-5" /></span>
                  <p role="status" className={styles.cameraTitle}>{cameraStatus === "starting" ? "Starting camera…" : cameraStatus === "error" ? "Camera Unavailable" : "Camera Is Off"}</p>
                  <p className="text-sm text-zinc-300">{cameraStatus === "error" ? cameraError : cameraStatus === "starting" ? "Allow access if your browser asks." : "Practice with the chord guide below, or turn on your camera to see targets on your fretboard."}</p>
                  {cameraStatus !== "starting" && (
                    <button type="button" className="workspace-primary mt-1 w-auto" onClick={startCamera}>
                      <Camera aria-hidden="true" className="size-4" /> {cameraStatus === "error" ? "Retry camera" : "Start camera"}
                    </button>
                  )}
                </div>
              </div>
            )}
          {controlsHidden && (
            <div className={styles.focusDock} data-practice-quick-controls>
              {step && <div className={styles.focusChord} aria-label="Chord preview">
                <div><span>Current</span><strong>{currentChordKey}</strong></div>
                {(song || queueMode) && <div><span>Next</span><strong>{upcomingChords.length ? progression[upcomingChords[0]].symbol : "—"}</strong></div>}
              </div>}
              <button type="button" aria-label="Show controls" className="workspace-secondary" onClick={(event) => {
                revealControls();
                if (event.detail === 0) window.requestAnimationFrame(() => practiceRef.current?.querySelector<HTMLButtonElement>('[aria-label="Practice Tools"] button')?.focus());
              }}>
                <SlidersHorizontal size={16} aria-hidden="true" /> <span className={styles.focusControlsLabel}>Show controls</span>
              </button>
              <button type="button" className="workspace-secondary" aria-label="Exit full screen" onClick={() => void toggleScreen()}>
                <Minimize size={18} aria-hidden="true" />
              </button>
            </div>
          )}
          </div>
          {cameraStatus === "ready" && modelStatus === "error" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/8 p-3 text-sm text-amber-100">
              <p role="status">Tracking could not fully start. Check your connection and retry.</p>
              <button type="button" className="workspace-secondary" onClick={retryTracking}>Retry Tracking</button>
            </div>
          )}
          {!draft && !step && song && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-(--gig-stroke) pt-3">
              <p className="text-sm text-zinc-300">No playable chords are saved for this song.</p>
              <Link href={`/dashboard/repertoire?chart=${encodeURIComponent(song.id)}`} className="workspace-secondary">Add Chord Chart</Link>
            </div>
          )}
          {!draft && step && <section className={styles.playback} hidden={controlsHidden} aria-label="Playback" data-song={Boolean(song)}>
            <div className={styles.controls}>
              <div className={styles.chordStrip}>
                {previousIndex !== undefined && previousIndex !== currentChordIndex && (
                  <p className={styles.previous}><span className={styles.kicker}>Previous</span><strong className="block">{progression[previousIndex].symbol}</strong></p>
                )}
                <p><span className={styles.kicker}>Current Chord</span><strong className={styles.currentChord}>{currentChordKey}</strong>
                  {song && (currentChordKey === "N.C." ? <span className="text-xs">No Chord</span>
                    : !currentChord ? <span className="text-xs text-amber-200">{standardTuning ? "Shape Unavailable" : "Shape Unavailable For This Tuning"}</span>
                      : capo > 0 && !canProjectShape ? <span className="text-xs text-amber-200">Calibrate In Setup</span> : null)}
                </p>
                {(song || queueMode) && <div className="min-w-12 border-l border-(--gig-stroke) pl-2">
                  <span className="text-xs">Up Next</span>
                  <ol className="flex items-baseline gap-1.5 max-md:flex-wrap max-md:gap-x-1">
                    {upcomingChords.map((index, position) => (
                      <li key={index} className={position === 0 ? "text-lg font-bold text-zinc-100" : "text-xs font-semibold text-zinc-400"}>
                        {progression[index].symbol}
                      </li>
                    ))}
                    {!upcomingChords.length && <li className="text-lg" aria-label="End Of Progression">—</li>}
                  </ol>
                </div>}
                {song && capo > 0 && <p className="border-l border-(--gig-stroke) pl-2 text-xs text-brand-200">Capo {capo}</p>}
              </div>
              <div className={styles.playActions}>
                <div className={styles.transport} role="group" aria-label="Chord Navigation">
                  <button type="button" aria-label="Previous Chord" disabled={previousIndex === undefined || previousIndex === currentChordIndex} className="workspace-secondary w-11 px-0 disabled:opacity-40" onClick={() => previousIndex !== undefined && selectChord(previousIndex)}><SkipBack aria-hidden="true" className="size-5" /></button>
                  {(song || automatic) && <button type="button" className="workspace-secondary w-11 px-0" onClick={restartClick}
                    aria-label={restartLabel} title={restartLabel}>
                    <RotateCcw aria-hidden="true" className="size-4" />
                  </button>}
                  <button type="button" aria-label="Next Chord" disabled={nextIndex === undefined || nextIndex === currentChordIndex} className="workspace-secondary w-11 px-0 disabled:opacity-40" onClick={() => nextIndex !== undefined && selectChord(nextIndex)}><SkipForward aria-hidden="true" className="size-5" /></button>
                </div>
                {song && section && <button ref={sectionPlayButtonRef} type="button" className="workspace-secondary gap-1.5 px-2.5" onClick={() => toggleClick("section")}
                  aria-label={sectionPlayLabel === "Play Section" ? sectionPlayLabel : `${sectionPlayLabel} Section`}
                  aria-keyshortcuts="Space" title={`${sectionPlayLabel} · ${section.label}`}>
                  {playbackMode === "section" && click.status === "playing" ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
                  {sectionPlayLabel}
                </button>}
                {mainPlaybackMode !== "section" && <button ref={playButtonRef} type="button" className="workspace-primary gap-1.5 px-2.5" onClick={() => toggleClick(mainPlaybackMode)}
                  aria-keyshortcuts="Space" title="Play or Pause (Space)">
                  {playbackMode === mainPlaybackMode && click.status === "playing" ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
                  {playbackLabel(mainPlaybackMode, mainPlaybackMode === "song" ? "Play whole song" : mainPlaybackMode === "queue" ? "Start timed practice" : "Start metronome")}
                </button>}
                <button type="button" className="workspace-secondary flex-wrap gap-x-1 gap-y-0 px-2.5 text-center" onClick={() => { click.stop(); setToolDialog("tempo"); }}>
                  {song ? "Song Timing" : "Practice Settings"}
                  <span className="text-xs tabular-nums text-zinc-300">{practiceBpm} BPM</span>
                </button>
                {song && <button type="button" className={"workspace-secondary px-3 " + (expanded ? "" : "lg:hidden")} onClick={() => setToolDialog("chart")}>Chart</button>}
                {click.beat && <span aria-live="off" className="inline-flex h-11 w-40 max-w-full shrink-0 items-center justify-center rounded-md bg-brand-400/15 px-2 text-center text-xs leading-tight tabular-nums text-brand-100">
                  {click.beat.countIn ? `Count-In ${click.beat.bar}/${countInBars} · Beat ${click.beat.index}`
                    : currentPlaybackMode !== "click" && barTiming ? `Bar ${click.beat.bar} · Beat ${click.beat.index}` : `Beat ${click.beat.index}`}
                </span>}
              </div>
              {song ? (
                <div className={styles.sectionProgress}>
                  <div className={styles.sectionPicker}>
                    <span className={styles.kicker}>Section</span>
                  {sections.length > 1 ? (
                    <select aria-label="Jump To Section" title={section?.label} className="workspace-input min-w-0 truncate px-2" value={step.section}
                      onChange={(event) => selectChord(sections[Number(event.target.value)].start)}>
                      {sections.map(({ label }, index) => <option key={index} value={index}>{label}</option>)}
                    </select>
                  ) : <span className="min-w-0 truncate" title={sections[0]?.label}>{sections[0]?.label}</span>}
                  </div>
                  <div className={styles.progressGroup}>
                    <span className="shrink-0 tabular-nums">Chord {currentChordIndex + 1} / {progression.length}</span>
                    <progress className={styles.progressTrack} aria-label="Song chord progress" max={progression.length} value={currentChordIndex + 1} />
                  </div>
                </div>
              ) : queueMode && <span className={styles.songProgress}>Queue {currentChordIndex + 1} / {progression.length}</span>}
            </div>
            {click.error && <p role="alert" className="w-full text-xs text-amber-200">{click.error}</p>}
          </section>}
          {toolDialog === "tempo" && (!song || !step) && <WorkspaceDialog title="Practice Settings" busy={false} onDismiss={() => setToolDialog(null)}>
            {practiceSettings}
            <button type="button" className="workspace-primary mt-4" onClick={() => setToolDialog(null)}>Done</button>
          </WorkspaceDialog>}
          {toolDialog === "bars" && song && step && <WorkspaceDialog title="Bar Timing" busy={false} wide onDismiss={() => setToolDialog("tempo")}>
            <BarTimingEditor sections={practiceSections} selected={step.section} saved={savedBars} onSave={(index, timing) => {
              setSongBars((current) => ({ ...current, [song.id]: { ...current[song.id], [index]: timing } }));
              selectChord(sections[index].start);
              setPlaybackMode("section");
              setAutomatic(true);
              setToolDialog("tempo");
            }} />
          </WorkspaceDialog>}
          {toolDialog === "tempo" && song && step && (
            <SongTimingDialog key={song.id} song={{ ...song, practiceTiming: savedSongTiming }} chart={rawChart} playingChart={chart} section={step.section}
              practiceSettings={practiceSettings} showPracticeSettings={automatic && !barTiming && !timingReady}
              onDismiss={() => setToolDialog(null)} onSaved={(timing) => {
                setSavedSongTimings((current) => ({ ...current, [song.id]: timing }));
                setSongBars((current) => {
                  const next = { ...current };
                  delete next[song.id];
                  return next;
                });
                setAutomatic(true);
                setPlaybackMode(null);
                setToolDialog(null);
              }} />
          )}
          {toolDialog === "chart" && <WorkspaceDialog title="Chord Chart" busy={false} wide onDismiss={() => setToolDialog(null)}>
            <PracticeChart chart={chart} current={currentChordIndex} onSelect={(index) => { selectChord(index); setToolDialog(null); }} />
          </WorkspaceDialog>}
          {toolDialog === "notes" && song && <WorkspaceDialog title="Rehearsal notes" busy={false} wide onDismiss={() => setToolDialog(null)}>
            <p className="mb-4 break-words text-sm font-medium text-brand-200">{song.title}</p>
            <SongRehearsalDetails song={song} />
          </WorkspaceDialog>}
          {toolDialog === "songs" && <WorkspaceDialog title="Choose a song" busy={false} wide onDismiss={() => setToolDialog(null)}>
            <PracticeSongPicker songs={library} error={libraryError} onRetry={() => void openSongChooser()} onSelect={(item) => {
              setChosenSong(item); setFreeMode(false); resetPractice(songTempo(item)); setToolDialog(null);
            }} />
          </WorkspaceDialog>}
          {toolDialog === "library" && <WorkspaceDialog title="Chord Library" busy={false} wide onDismiss={() => setToolDialog(null)}>
            <PracticeLibrary initialShape={(!song && freeEntries[currentChordIndex]) || freeChord} queue={queue} onQueueChange={(entries) => {
              setQueue(entries);
              if (queueMode) { resetPractice(100); if (!entries.length) setQueueMode(false); }
            }} onPractice={practiceShape} onRunQueue={() => {
              setFreeMode(true); setQueueMode(true); resetPractice(100); setToolDialog(null);
            }} />
          </WorkspaceDialog>}
          {toolDialog === "settings" && (
            <WorkspaceDialog title="Camera setup and calibration" busy={false} wide onDismiss={() => setToolDialog(null)}>
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <section aria-label="Camera" className="flex min-w-0 flex-col gap-4 rounded-xl border border-(--gig-stroke) bg-white/[0.02] p-4">
                    <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <h3 className="text-sm font-semibold text-amber-200">Camera</h3>
                      <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2 py-1 text-xs text-zinc-300">
                        <span aria-hidden="true" className={`size-1.5 rounded-full ${cameraStatus === "ready" ? "bg-emerald-400" : cameraStatus === "error" ? "bg-red-300" : "bg-zinc-500"}`} />
                        {cameraStatus === "ready" ? "On" : cameraStatus === "starting" ? "Starting camera" : cameraStatus === "error" ? "Unavailable" : "Off"}
                      </span>
                    </div>
                    <label className="block space-y-1 text-sm">
                      <span>Playing hand</span>
                      <select className="workspace-input" value={isRightHandedPlayer ? "right" : "left"} onChange={(event) => {
                        frettingLandmarksRef.current = null;
                        setLockedFingersCount(0);
                        setIsRightHandedPlayer(event.target.value === "right");
                      }}>
                        <option value="right">Right-handed</option>
                        <option value="left">Left-handed</option>
                      </select>
                    </label>
                    <p className="text-xs leading-relaxed text-zinc-400">{cameraStatus === "ready" ? activeCamera : preferredCamera}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" aria-label="Switch front and rear camera" className="workspace-secondary min-w-0 px-2" onClick={switchCamera}>
                        <RefreshCw aria-hidden="true" className="size-4 shrink-0" /> Switch camera
                      </button>
                      {cameraStatus === "ready" || cameraStatus === "starting" ? (
                        <button type="button" className="workspace-secondary min-w-0 px-2" onClick={stopCamera}>Turn off</button>
                      ) : (
                        <button type="button" className="workspace-secondary min-w-0 px-2" onClick={startCamera}>Start camera</button>
                      )}
                    </div>
                  </section>
                  <section aria-label="Guitar calibration" className="flex min-w-0 flex-col gap-4 rounded-xl border border-(--gig-stroke) bg-white/[0.02] p-4">
                    <h3 className="flex min-h-7 items-center text-sm font-semibold text-amber-200">Guitar calibration</h3>
                    <label className="block space-y-1 text-sm">
                      <span>Guitar profile</span>
                      <select className="workspace-input" value={calibrations.selected} disabled={draft !== null || calibrations.profiles.length === 0}
                        onChange={(event) => saveProfiles(calibrations.profiles, event.target.value)}>
                        <option value="">Basic overlay</option>
                        {calibrations.profiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                      </select>
                    </label>
                    <p className="text-xs leading-relaxed text-zinc-400">{cameraStatus === "ready"
                      ? "Keep marker #0 in the same spot for this profile."
                      : "Start the camera to calibrate your guitar."}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="workspace-primary w-full! min-w-0 px-2" disabled={cameraStatus !== "ready" || draft !== null} onClick={() => {
                        setToolDialog(null);
                        startCalibration();
                      }}>Calibrate guitar</button>
                      <button type="button" aria-label="Get the calibration marker" className="workspace-secondary min-w-0 px-2" onClick={() => setToolDialog("marker")}>
                        <Printer aria-hidden="true" className="size-4 shrink-0" /> Get marker
                      </button>
                    </div>
                    {activeCalibration && <div className="grid grid-cols-2 gap-2 border-t border-(--gig-stroke) pt-3">
                      <button type="button" className="workspace-secondary" disabled={cameraStatus !== "ready" || draft !== null} onClick={() => {
                        setToolDialog(null);
                        click.stop();
                        setGuitarName(activeCalibration.name);
                        setCalibrationError("");
                        setDraftFret(activeCalibration.referenceFret ?? 3);
                        setReviewingSaved(true);
                        setDraft(activeCalibration.anchors);
                      }}>Check alignment</button>
                      <button type="button" className="workspace-secondary text-red-200 hover:border-red-400/40"
                        disabled={draft !== null} onClick={() => { setCalibrationError(""); setToolDialog("delete-profile"); }}>
                        <Trash2 aria-hidden="true" className="size-4" /> Delete profile
                      </button>
                    </div>}
                    {!draft && calibrationError && <p role="alert" className="text-xs text-amber-200">{calibrationError}</p>}
                  </section>
                </div>
                <section aria-label="Tracking tools" className="space-y-3 rounded-xl border border-(--gig-stroke) bg-white/[0.02] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-amber-200">Tracking tools</h3>
                    <button type="button" className="workspace-secondary" aria-pressed={showTrackingCheck}
                      onClick={() => {
                        setShowTrackingCheck(!showTrackingCheck);
                        setToolDialog(null);
                      }}>
                      {showTrackingCheck ? "Hide tracking check" : "Show tracking check"}
                    </button>
                  </div>
                  <div className="flex flex-col gap-3 rounded-lg border border-(--gig-stroke) bg-black/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-zinc-400">If your camera mixes up left and right, swap its hand labels.</p>
                    <button type="button" aria-pressed={swapHandLabels} className="workspace-secondary shrink-0 px-3" onClick={() => {
                      resetTrackingFeedback();
                      setSwapHandLabels((value) => !value);
                    }}>Swap hand labels</button>
                  </div>
                  {!activeCalibration && <details className="rounded-lg border border-(--gig-stroke) bg-black/10 px-3">
                    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Fine-tune basic overlay</summary>
                    <div className="space-y-2 pb-3">{[
                      { label: "Marker-to-nut distance", value: nutOffsetRatio, min: 0, max: 80, set: setNutOffsetRatio },
                      { label: "Fret spacing", value: fretSpacingRatio, min: 80, max: 180, set: setFretSpacingRatio },
                      { label: "Neck width", value: neckWidthRatio, min: 100, max: 220, set: setNeckWidthRatio },
                    ].map(({ label, value, min, max, set }) => (
                      <label key={label} className="block text-sm">
                        <span className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums text-zinc-300">{Math.round(value * 100)}%</span></span>
                        <input type="range" min={min} max={max} value={Math.round(value * 100)} onChange={(event) => set(Number(event.target.value) / 100)} className="h-8 w-full accent-brand-300" />
                      </label>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" aria-pressed={invertNeckDirection} className="workspace-secondary" onClick={() => setInvertNeckDirection((value) => !value)}>Flip neck</button>
                      <button type="button" className="workspace-secondary" onClick={() => {
                        setNutOffsetRatio(0.35);
                        setFretSpacingRatio(1.20);
                        setNeckWidthRatio(1.65);
                        setInvertNeckDirection(false);
                      }}>Reset</button>
                    </div>
                    </div>
                  </details>}
                  <ul aria-label="Finger colors" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-300">
                    {fingerColors.map(({ number, label, color }) => (
                      <li key={number} className="flex items-center gap-1.5">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} /> F{number} · {label}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </WorkspaceDialog>
          )}
          {toolDialog === "delete-profile" && activeCalibration && (
            <WorkspaceDialog title="Delete Guitar Profile?" busy={false} onDismiss={() => setToolDialog("settings")}>
              <p className="text-sm text-zinc-300">Remove <strong className="break-words text-zinc-100">{activeCalibration.name}</strong> from this browser and switch to Basic Overlay?</p>
              {calibrationError && <p role="alert" className="mt-3 text-sm text-red-200">{calibrationError}</p>}
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" className="workspace-secondary" onClick={() => { setCalibrationError(""); setToolDialog("settings"); }}>Cancel</button>
                <button type="button" className="workspace-secondary border-red-400/40 bg-red-500/15 text-red-200 hover:bg-red-500/25" onClick={deleteActiveProfile}>Delete Guitar Profile</button>
              </div>
            </WorkspaceDialog>
          )}
          {toolDialog === "marker" && (
            <WorkspaceDialog title="ArUco Marker #0" busy={false} onDismiss={() => setToolDialog("settings")}>
              <div className="space-y-4">
                <p className="text-sm text-zinc-300">Print at actual size (100%). Place the marker flat on the front of the headstock, just above the nut.</p>
                <div className="mx-auto w-fit rounded-xl bg-white p-5">
                  <div role="img" aria-label="Printable ArUco Marker Number Zero" className="rehearsal-print-marker size-37 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: markerSVG }} />
                </div>
                <p className="text-sm text-zinc-300">Print size: 25 × 25 mm.</p>
                <button type="button" onClick={() => window.print()} className="workspace-primary">
                  <Printer aria-hidden="true" className="size-4" /> Print marker
                </button>
              </div>
            </WorkspaceDialog>
          )}
          {expanded && !controlsHidden && <ul aria-label="Finger Colors" className={`${styles.fullscreenLegend} flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-300 max-md:gap-x-2`}>
            {fingerColors.map(({ number, label, color }) => <li key={number} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: color }} /> F{number} · {label}
            </li>)}
            <li className="text-emerald-300">Green · Visually Aligned</li>
            <li>Gray · Tracking Uncertain</li>
          </ul>}
        </section>

        <aside className={expanded ? "hidden" : styles.reference} aria-label="Rehearsal Setup">
          <section className={`workspace-panel ${styles.module}`}>
            <p className={styles.kicker}>Fretboard Reference</p>
            <h2>{song ? "Song Chords" : queueMode ? "Practice Queue" : "Free Practice"}</h2>
            {!song && queueMode && <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto" aria-label="Chord Progression">
              {progression.map(({ symbol }, index) => (
                <button key={index} type="button" aria-pressed={index === currentChordIndex} aria-label={`Select chord ${index + 1}: ${symbol}`}
                  onClick={() => selectChord(index)}
                  className={`min-h-11 min-w-11 rounded-lg border px-2 text-sm font-semibold ${index === currentChordIndex ? "border-brand-300/40 bg-brand-400/15 text-brand-100" : "border-white/10 text-zinc-300 hover:bg-white/5"}`}>
                  {symbol}
                </button>
              ))}
            </div>}
            {song && arrangement?.writtenKey && step && <p className="text-sm text-brand-200">{arrangement.writtenKey} Shapes{capo > 0 && ` · Capo ${capo}`}</p>}
            {song?.tuning && step && <p className="text-sm text-zinc-300">Tuning · {song.tuning}</p>}
            {song && arrangement?.preview && arrangement.preview.status !== "ready" && step && (
              <p className="text-sm text-amber-200">Showing the chart as written{arrangement.chartSoundingKey ? ` (sounds in ${arrangement.chartSoundingKey})` : ""}.</p>
            )}
            {currentChord && <p className="text-sm text-zinc-300"><strong className="block text-zinc-100">{currentChord.name}</strong>{currentChord.description}</p>}
            {!song && currentChord && <ShapeDiagram shape={currentChord} />}
            {song && !step && <p className="text-sm text-zinc-400">Save a chart in Repertoire to rehearse this song.</p>}
            {canProjectShape && <p className={`truncate text-sm tabular-nums ${lockedFingersCount ? "text-emerald-300" : "text-zinc-400"}`}>
              {lockedFingersCount ? `${lockedFingersCount} ${lockedFingersCount === 1 ? "Target" : "Targets"} Visually Aligned`
                : cameraStatus !== "ready" ? "Camera Is Off" : isMarkerDetected ? handVisible ? "Find The Fret" : "Keep your fretting hand in view." : "Point the camera at the printed marker on the headstock."}
            </p>}
          </section>
          {!song && <PracticeLibraryOverview current={!queueMode ? currentChordKey : undefined} queueLength={queue.length}
            disabled={Boolean(draft)} onPractice={practiceShape} onExpand={() => setToolDialog("library")} />}
          <details className={`workspace-panel ${styles.legend}`}>
            <summary>Finger Colors</summary>
            <ul className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs text-zinc-300 max-md:grid-cols-3 max-md:gap-1">
              {fingerColors.map(({ number, label, color }) => (
                <li key={number} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  F{number} · {label}
                </li>
              ))}
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: matchColor }} />
                Visually Aligned
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-zinc-400" />
                Uncertain
              </li>
            </ul>
          </details>
          {song && step && <section className="workspace-panel hidden flex-1 flex-col gap-2 p-3 lg:flex">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Chord Chart</h2>
              <button type="button" className="min-h-9 rounded-md px-2 text-xs font-medium text-brand-200 hover:bg-white/5"
                onClick={() => setToolDialog("chart")} aria-label="Expand Chord Chart">Expand</button>
            </div>
            <PracticeChart chart={chart} current={currentChordIndex} onSelect={selectChord} fill />
          </section>}
        </aside>
      </div>

    </div>
  );
}

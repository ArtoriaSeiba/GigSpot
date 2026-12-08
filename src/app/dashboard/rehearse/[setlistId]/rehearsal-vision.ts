import type { HandLandmarkerOptions } from "@mediapipe/tasks-vision";

// Keep the WASM runtime aligned with the installed Tasks Vision package.
export const visionWasmPath = "/vision/1.2.3/wasm";

export function handLandmarkerOptions(delegate: "CPU" | "GPU"): HandLandmarkerOptions {
  return {
    baseOptions: {
      modelAssetPath: "/vision/1.2.3/hand_landmarker.task",
      delegate,
    },
    runningMode: "VIDEO",
    // Consider both candidates so the nearer-to-camera strumming hand cannot crowd out the fretting hand.
    numHands: 2,
    minHandDetectionConfidence: 0.35,
    minHandPresenceConfidence: 0.35,
    minTrackingConfidence: 0.35,
  };
}

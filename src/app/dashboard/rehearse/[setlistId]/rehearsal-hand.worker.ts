import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { handLandmarkerOptions, visionWasmPath } from "./rehearsal-vision";

async function start() {
  try {
    const vision = await FilesetResolver.forVisionTasks(visionWasmPath);
    const landmarker = await HandLandmarker.createFromOptions(vision, handLandmarkerOptions("CPU"));
    self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
      const { frame, time } = data;
      try {
        const { landmarks, handednesses } = landmarker.detectForVideo(frame, time);
        self.postMessage({ type: "sample", landmarks, handednesses });
      } catch {
        self.postMessage({ type: "error" });
      } finally {
        frame.close();
      }
    };
    self.postMessage({ type: "ready" });
  } catch {
    self.postMessage({ type: "error" });
  }
}

void start();

export const chordModelSha256 = "f186d16926664e3e8d002dc57f325605bdd5f338c4c505aadb4cf7b420f55d6d";
export const onnxRuntimeVersion = "1.31.1";

export function browserOnnxEnabled() {
  return process.env.NODE_ENV === "development" || process.env.ENABLE_BROWSER_ONNX === "true";
}

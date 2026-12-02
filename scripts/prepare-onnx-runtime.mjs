import { copyFile, mkdir, readFile } from "node:fs/promises";

const installed = new URL("../node_modules/onnxruntime-web/", import.meta.url);
const { version } = JSON.parse(await readFile(new URL("package.json", installed), "utf8"));
const destination = new URL("../public/onnx/" + version + "/", import.meta.url);

await mkdir(destination, { recursive: true });
await Promise.all(["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"].map((file) =>
  copyFile(new URL("dist/" + file, installed), new URL(file, destination)),
));

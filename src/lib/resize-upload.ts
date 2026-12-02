import { maxImageBytes } from "@/lib/upload-limits";

export async function resizeUpload(file: File, limit: number) {
  if (!file.size || file.size > 20 * 1024 * 1024) throw new Error("Choose a photo under 20 MiB.");
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image resizing is unavailable.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.84));
    if (!blob) throw new Error("The photo could not be resized.");
    const fileBlob = blob.size > maxImageBytes
      ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.68))
      : blob;
    if (!fileBlob || fileBlob.size > maxImageBytes) throw new Error("Choose a photo that can be resized to 2 MiB or less.");
    return new File([fileBlob], "photo." + (fileBlob.type === "image/webp" ? "webp" : "png"), { type: fileBlob.type });
  } finally {
    bitmap.close();
  }
}

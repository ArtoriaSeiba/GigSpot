import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { maxImageBytes } from "@/lib/upload-limits";

export class UploadError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const maxFormBytes = 2 * maxImageBytes + 64 * 1024;

export async function readUploadForm(request: Request) {
  const contentType = request.headers.get("Content-Type");
  if (!request.body || !contentType?.startsWith("multipart/form-data;")) throw new UploadError("Send a multipart image form.");
  const tooLarge = () => new UploadError("The image form is too large.", 413);
  if (Number(request.headers.get("Content-Length")) > maxFormBytes) throw tooLarge();

  let bytes = 0;
  const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxFormBytes) throw tooLarge();
      controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError("The image form could not be read.");
  }
}

let storage: { client: S3Client; bucket: string } | undefined;

function getStorage() {
  const { S3_REGION, S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE } = process.env;
  if (!S3_BUCKET || !S3_REGION || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new UploadError("Image storage is not configured.", 503);
  }
  return storage ??= {
    bucket: S3_BUCKET,
    client: new S3Client({
      region: S3_REGION,
      endpoint: S3_ENDPOINT || undefined,
      forcePathStyle: S3_FORCE_PATH_STYLE === "true",
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    }),
  };
}

export async function saveImage(file: FormDataEntryValue | null, scope: "band" | "user", owner: string, width: number) {
  if (file === null) return undefined;
  const types: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
  if (!(file instanceof File) || !file.size || file.size > maxImageBytes || !Object.hasOwn(types, file.type)) {
    throw new UploadError("Choose a JPEG, PNG, or WebP image up to 2 MiB.");
  }
  const { client, bucket } = getStorage();
  const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000 });
  const buffer = await (async () => {
    try {
      const metadata = await image.metadata();
      if (metadata.format !== types[file.type] || (metadata.pages ?? 1) > 1) throw new Error("Invalid image");
      return await image.rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
    } catch {
      throw new UploadError("The image could not be decoded or is too large.");
    }
  })();
  const key = `${scope}/${owner}/${randomUUID()}.webp`;
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: "image/webp" }), { abortSignal: AbortSignal.timeout(12_000) });
  return `/api/media/${key}`;
}

export async function readImage(key: string, signal: AbortSignal) {
  const { client, bucket } = getStorage();
  return client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: signal });
}

export async function discardImage(url: string | null | undefined, scope: "band" | "user", owner: string) {
  if (!url?.startsWith(`/api/media/${scope}/${owner}/`)) return;
  try {
    const { client, bucket } = getStorage();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: url.slice("/api/media/".length) }), { abortSignal: AbortSignal.timeout(5000) });
  } catch (error) {
    console.warn("Could not remove superseded media", error instanceof Error ? error.name : "StorageError");
  }
}

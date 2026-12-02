import { createHash } from "node:crypto";

export const passwordResetCooldown = 5 * 60 * 1000;
export const passwordResetLifetime = 60 * 60 * 1000;
export const passwordResetPrefix = "password-reset:";

export function resetTokenDigest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 191 && /^[^\s@<>(),:;"\\]+@[^\s@<>(),:;"\\]+\.[^\s@<>(),:;"\\]+$/.test(email) ? email : null;
}

export function validNewPassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= 8 && Buffer.byteLength(password) <= 72;
}

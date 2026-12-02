export function safeAuthCallback(value: string | null | undefined, origin?: string) {
  if (!value || value.length > 2048 || /[\\\x00-\x20\x7f]/.test(value) || value.startsWith("//")) return null;
  if (!value.startsWith("/") && !origin) return null;
  const base = origin ?? "https://gigspot.invalid";
  try {
    const url = new URL(value, base);
    if (url.origin !== base || url.username || url.password || url.pathname.startsWith("//")) return null;
    if (/^\/(?:api|login|register|forgot-password|reset-password)(?:\/|$)/i.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export function authHref(path: "/login" | "/register" | "/forgot-password", callback: string | null) {
  return callback ? `${path}?${new URLSearchParams({ callbackUrl: callback })}` : path;
}

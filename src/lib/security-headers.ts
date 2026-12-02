export function contentSecurityPolicy(nonce?: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    ["script-src 'self' 'wasm-unsafe-eval'", nonce && "'nonce-" + nonce + "'", dev && "'unsafe-eval'"].filter(Boolean).join(" "),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https://lh3.googleusercontent.com https://*.mzstatic.com",
    "font-src 'self'",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com" + (dev ? " ws: wss:" : ""),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
  ].join("; ");
}

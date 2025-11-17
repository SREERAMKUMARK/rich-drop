// client/src/utils/makeUrl.js
const VITE_API_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_API_BASE) || "";
const API_BASE = VITE_API_BASE ? VITE_API_BASE.replace(/\/+$/, "") : "";

/**
 * Convert stored image identifier to usable URL.
 * - Accepts absolute URLs (https://...), protocol-relative, data: URIs.
 * - Accepts server-relative paths (/uploads/...) or bare filenames (abc.jpg -> /uploads/abc.jpg).
 * - Encodes segments to handle spaces/unicode.
 */
export default function makeUrl(u) {
  if (!u) return "/placeholder.png";
  const s = String(u).trim();

  // data URL
  if (/^data:/i.test(s)) return s;

  // absolute or protocol-relative
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // normalize to /uploads/<filename> if bare filename provided
  const raw = s.startsWith("/") ? s : `/uploads/${s}`;

  // encode segments but keep slashes
  const segments = raw.split("/").map((seg) => encodeURIComponent(seg));
  const encoded = segments.join("/").replace(/%2F/g, "/");

  if (API_BASE) return `${API_BASE}${encoded}`;
  return `${window.location.origin}${encoded}`;
}

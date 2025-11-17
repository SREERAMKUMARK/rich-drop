// client/src/utils/makeUrl.js
const VITE_API_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_API_BASE) || "";

const API_BASE = VITE_API_BASE ? VITE_API_BASE.replace(/\/+$/, "") : "";

/**
 * Convert image filename/path to a fully usable URL.
 * Supports:
 *  - absolute URLs (https://...)
 *  - data URLs (data:image/png;base64,...)
 *  - /uploads/... paths
 *  - bare filenames: abc.jpg → /uploads/abc.jpg
 */
export default function makeUrl(u) {
  if (!u) return "/placeholder.png";

  const s = String(u).trim();

  // data URL
  if (/^data:/i.test(s)) return s;

  // absolute or protocol relative URL
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // normalize to /uploads/<filename> if not starting with /
  const raw = s.startsWith("/") ? s : `/uploads/${s}`;

  // encode segments to fix spaces, unicode
  const segments = raw.split("/").map((seg) => encodeURIComponent(seg));
  const encoded = segments.join("/").replace(/%2F/g, "/");

  if (API_BASE) return `${API_BASE}${encoded}`;
  return `${window.location.origin}${encoded}`;
}

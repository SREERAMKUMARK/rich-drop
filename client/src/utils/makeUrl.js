// client/src/utils/makeUrl.js
// Robust image URL builder used throughout the frontend.
//
// Priority for base URL (in order):
// 1. VITE_UPLOADS_BASE (if set) -> used for upload-hosted static files
// 2. VITE_API_BASE or VITE_API_URL (if set) -> used as backend origin
// 3. FALLBACK_BACKEND (hardcoded; temporary emergency fallback)
// 4. window.location.origin (last resort)
//
// Stores/DB values supported:
//  - absolute URLs (https://...)
//  - protocol-relative (//...)
//  - data URLs (data:image/...)
//  - leading-slash server-relative (/uploads/...)
 // - bare filenames ("abc.jpg") -> treated as /uploads/abc.jpg

const env = (import.meta && import.meta.env) || {};

const VITE_UPLOADS_BASE = env.VITE_UPLOADS_BASE || "";
const VITE_API_BASE = env.VITE_API_BASE || env.VITE_API_URL || "";
// Temporary emergency fallback — replace with your backend origin if different.
const FALLBACK_BACKEND = "https://rich-drop-server.onrender.com";

function stripTrailingSlash(s) {
  return s ? s.replace(/\/+$/, "") : s;
}

const uploadsBase = VITE_UPLOADS_BASE
  ? stripTrailingSlash(VITE_UPLOADS_BASE)
  : (VITE_API_BASE ? `${stripTrailingSlash(VITE_API_BASE)}/uploads` : "");

const apiBase = VITE_API_BASE ? stripTrailingSlash(VITE_API_BASE) : "";

// choose the best base we have
const BEST_BASE = uploadsBase || apiBase || stripTrailingSlash(FALLBACK_BACKEND);

/**
 * Convert image filename/path to a fully usable URL.
 */
export default function makeUrl(u) {
  if (!u) return "/placeholder.png";

  const s = String(u).trim();

  // data URL -> return as-is
  if (/^data:/i.test(s)) return s;

  // absolute url (http/https) or protocol-relative (//) -> return as-is (fix protocol-relative)
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // If it already starts with /uploads or uploads, map to uploads base if available,
  // otherwise return server-relative path using BEST_BASE.
  let normalized = s;

  // If bare filename (no leading slash, no path), prepend uploads/
  if (!normalized.startsWith("/")) {
    normalized = `/uploads/${normalized}`;
  }

  // If normalized now starts with /uploads and we have a VITE_UPLOADS_BASE, use it directly.
  if (uploadsBase && normalized.startsWith("/uploads")) {
    // remove leading slash from normalized and combine with uploadsBase
    const tail = normalized.replace(/^\/+/, "");
    return `${stripTrailingSlash(uploadsBase)}/${encodePathSegments(tail)}`.replace(/%2F/g, "/");
  }

  // Otherwise use BEST_BASE + normalized
  const tail = normalized.replace(/^\/+/, "");
  return `${stripTrailingSlash(BEST_BASE)}/${encodePathSegments(tail)}`.replace(/%2F/g, "/");
}

// Helper: encode each segment but keep slashes
function encodePathSegments(p) {
  return p
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

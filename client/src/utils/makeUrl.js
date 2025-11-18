// client/src/utils/makeUrl.js
// Robust URL builder for product images.
// Supports: absolute URLs, data URIs, "/uploads/..." server paths,
// bare filenames ("abc.jpg") and optional VITE_UPLOADS_BASE.

/* NOTE: Vercel / your deployment uses VITE_API_URL and VITE_UPLOADS_BASE.
   This file reads those exact names. */

const VITE_API_URL =
  (import.meta && import.meta.env && import.meta.env.VITE_API_URL) || "";
const VITE_UPLOADS_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_UPLOADS_BASE) || "";

/* normalize base values (remove trailing slashes) */
const API_BASE = VITE_API_URL ? VITE_API_URL.replace(/\/+$/, "") : "";
const UPLOADS_BASE_RAW = VITE_UPLOADS_BASE
  ? VITE_UPLOADS_BASE.replace(/\/+$/, "")
  : "";

/* derived uploads base:
   - if user provided VITE_UPLOADS_BASE, use it
   - otherwise fall back to `${API_BASE}/uploads`
*/
const UPLOADS_BASE = UPLOADS_BASE_RAW || (API_BASE ? `${API_BASE}/uploads` : "");

/**
 * Convert image filename/path to a fully usable URL.
 * Behavior:
 *  - data URIs returned unchanged
 *  - absolute URLs returned unchanged
 *  - values starting with "/uploads/" are resolved against UPLOADS_BASE or API_BASE
 *  - values starting with "uploads/" are treated like "/uploads/..."
 *  - bare filenames "a.jpg" are treated as "/uploads/<name>" resolved against UPLOADS_BASE
 */
export default function makeUrl(u) {
  if (!u) return "/placeholder.png";

  const s = String(u).trim();

  // data URI
  if (/^data:/i.test(s)) return s;

  // absolute or protocol-relative URL
  if (/^(https?:)?\/\//i.test(s)) {
    // e.g. //cdn.example.com/..  -> keep protocol
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // helper: safe base (prefer UPLOADS_BASE, fallback to API_BASE, fallback to origin)
  const originBase = API_BASE || window.location.origin || "";
  const uploadsBase = UPLOADS_BASE || (originBase ? `${originBase}/uploads` : "/uploads");

  // Normalize incoming value to *start with* "/uploads/..."
  let normalized;
  if (s.startsWith("/uploads/")) {
    normalized = s; // already good
  } else if (s.startsWith("uploads/")) {
    normalized = `/${s}`;
  } else if (s.startsWith("/")) {
    // some other absolute path on server — prefer API_BASE + path
    normalized = s;
  } else {
    // bare filename -> treat as uploads/<filename>
    normalized = `/uploads/${s}`;
  }

  // Now construct final URL carefully to avoid double "/uploads" if uploadsBase already ends with "/uploads"
  const uploadsBaseNormalized = uploadsBase.replace(/\/+$/, ""); // no trailing slash
  if (/^\/uploads\//.test(normalized)) {
    // normalized starts with "/uploads/..."
    // if uploadsBaseNormalized already endsWith "/uploads", append the rest without duplicating
    if (uploadsBaseNormalized.toLowerCase().endsWith("/uploads")) {
      return uploadsBaseNormalized + normalized.replace(/^\/uploads/, "");
    }
    // otherwise simply concat
    return uploadsBaseNormalized + normalized;
  }

  // fallback: join originBase + normalized
  const baseNoSlash = (originBase || "").replace(/\/+$/, "");
  return baseNoSlash + normalized;
}

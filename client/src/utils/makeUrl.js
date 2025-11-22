// client/src/utils/makeUrl.js
// Robust URL builder for product images. Backwards-compatible env names.

const VITE_API_URL =
  (import.meta && import.meta.env && import.meta.env.VITE_API_URL) || "";
const VITE_API_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_API_BASE) || "";
// accept either VITE_UPLOADS_BASE or VITE_UPLOADS (old name)
const VITE_UPLOADS_BASE =
  (import.meta && import.meta.env && (import.meta.env.VITE_UPLOADS_BASE || import.meta.env.VITE_UPLOADS)) || "";
// Optional Cloudinary base (if you want to construct cloudinary URLs for bare filenames)
const VITE_CLOUDINARY_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_CLOUDINARY_BASE) || "";

/* prefer explicit API_BASE, fallback to API_URL, fallback to empty */
const API_BASE = (VITE_API_BASE || VITE_API_URL || "").replace(/\/+$/, "");
const UPLOADS_BASE_RAW = VITE_UPLOADS_BASE ? VITE_UPLOADS_BASE.replace(/\/+$/, "") : "";
const UPLOADS_BASE = UPLOADS_BASE_RAW || (API_BASE ? `${API_BASE}/uploads` : "");

/* helper */
function joinNoDuplicate(base, path) {
  if (!base) return path;
  const b = String(base).replace(/\/+$/, "");
  const p = String(path).replace(/^\/+/, "");
  return `${b}/${p}`;
}

export default function makeUrl(u) {
  if (!u) return "/placeholder.png";
  const s = String(u).trim();
  if (s === "") return "/placeholder.png";

  // data/blob URI -> unchanged
  if (/^(data|blob):/i.test(s)) return s;

  // absolute URL (cloudinary or other) or protocol-relative -> unchanged (but fix protocol-relative)
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // absolute path starting with '/'
  if (s.startsWith("/")) {
    // if it's an uploads path, resolve against UPLOADS_BASE if configured
    if (s.startsWith("/uploads/")) {
      if (UPLOADS_BASE) {
        const baseNorm = UPLOADS_BASE.replace(/\/+$/, "");
        if (baseNorm.toLowerCase().endsWith("/uploads")) {
          return baseNorm + s.replace(/^\/uploads/, "");
        }
        return baseNorm + s;
      }
      return window.location.origin.replace(/\/+$/, "") + s;
    }

    // other absolute path -> prefer API_BASE if configured
    if (API_BASE) return API_BASE + s;
    return window.location.origin.replace(/\/+$/, "") + s;
  }

  // starts with 'uploads/' -> treat as '/uploads/...'
  if (s.startsWith("uploads/")) {
    const normalized = `/${s}`;
    if (UPLOADS_BASE) return joinNoDuplicate(UPLOADS_BASE, normalized.replace(/^\//, ""));
    return window.location.origin.replace(/\/+$/, "") + normalized;
  }

  // bare filename or relative path (no leading slash)
  if (UPLOADS_BASE) return joinNoDuplicate(UPLOADS_BASE, s);
  if (VITE_CLOUDINARY_BASE) return joinNoDuplicate(VITE_CLOUDINARY_BASE, s);

  return joinNoDuplicate(window.location.origin.replace(/\/+$/, ""), `/uploads/${s}`);
}

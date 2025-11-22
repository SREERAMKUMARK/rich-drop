// client/src/utils/makeUrl.js
// Robust URL builder for product images.
// Supports: absolute URLs, data URIs, "/uploads/..." server paths,
// bare filenames ("abc.jpg") and optional VITE_UPLOADS_BASE or VITE_CLOUDINARY_BASE.

/* ENV vars (set in Vercel / Render or .env) */
const VITE_API_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_API_BASE) || "";
const VITE_UPLOADS_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_UPLOADS_BASE) || "";
// Optional Cloudinary base e.g. "https://res.cloudinary.com/<cloudName>/image/upload"
const VITE_CLOUDINARY_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_CLOUDINARY_BASE) || "";

/* Normalized bases (no trailing slash) */
const API_BASE = VITE_API_BASE ? VITE_API_BASE.replace(/\/\/+$/, "") : "";
const UPLOADS_BASE_RAW = VITE_UPLOADS_BASE ? VITE_UPLOADS_BASE.replace(/\/\/+$/, "") : "";
const UPLOADS_BASE = UPLOADS_BASE_RAW || (API_BASE ? `${API_BASE}/uploads` : "");

/* helper to safely join base + path (avoid duplicate slashes) */
function joinNoDuplicate(base, path) {
  if (!base) return path;
  const b = String(base).replace(/\/\/+$/, "");
  const p = String(path).replace(/^\/+/, "");
  return `${b}/${p}`;
}

/**
 * makeUrl(u)
 *
 * - u may be:
 *    - undefined/null -> "/placeholder.png"
 *    - data:... or blob:... -> returned unchanged
 *    - absolute URL (https://... or //cdn...) -> returned unchanged (protocol-prefixed)
 *    - "/uploads/..." or "uploads/..." -> resolved against UPLOADS_BASE (or API_BASE)
 *    - path starting with "/" -> resolved against API_BASE or origin
 *    - bare filename "abc.jpg" -> resolved against UPLOADS_BASE if provided,
 *         otherwise against optional CLOUDINARY_BASE (if provided),
 *         otherwise `/uploads/<filename>` on current origin.
 */
export default function makeUrl(u) {
  if (!u) return "/placeholder.png";
  const s = String(u).trim();
  if (s === "") return "/placeholder.png";

  // data or blob URIs
  if (/^(data|blob):/i.test(s)) return s;

  // absolute URLs and protocol-relative URLs
  if (/^(https?:)?\/\//i.test(s)) {
    // protocol-relative (//cdn.example.com/...). Use current page protocol.
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }

  // If value already looks like an absolute path on server (e.g. "/uploads/abc.jpg" or "/files/x.png")
  if (s.startsWith("/")) {
    // Prefer resolving via UPLOADS_BASE or API_BASE if the path is inside uploads,
    // otherwise attach to API_BASE if available else use origin.
    if (s.startsWith("/uploads/")) {
      if (UPLOADS_BASE) {
        // If UPLOADS_BASE already ends with /uploads we avoid duplication
        const uploadsBaseNormalized = UPLOADS_BASE.replace(/\/\/+$/, "");
        if (uploadsBaseNormalized.toLowerCase().endsWith("/uploads")) {
          return uploadsBaseNormalized + s.replace(/^\/uploads/, "");
        }
        return uploadsBaseNormalized + s;
      }
      // fallback: resolve against origin
      return window.location.origin.replace(/\/\/+$/, "") + s;
    }

    // non-uploads absolute path: prefer API_BASE if set
    if (API_BASE) return API_BASE.replace(/\/\/+$/, "") + s;
    return window.location.origin.replace(/\/\/+$/, "") + s;
  }

  // if starts with "uploads/" treat like "/uploads/..."
  if (s.startsWith("uploads/")) {
    const normalized = `/${s}`;
    if (UPLOADS_BASE) {
      const uploadsBaseNormalized = UPLOADS_BASE.replace(/\/\/+$/, "");
      if (uploadsBaseNormalized.toLowerCase().endsWith("/uploads")) {
        return uploadsBaseNormalized + normalized.replace(/^\/uploads/, "");
      }
      return uploadsBaseNormalized + normalized;
    }
    return window.location.origin.replace(/\/\/+$/, "") + normalized;
  }

  // Bare filename or relative path (no leading slash, no protocol)
  // First, if UPLOADS_BASE configured -> use it
  if (UPLOADS_BASE) {
    // If UPLOADS_BASE already ends with /uploads and the filename starts without it, this join handles correctly
    return joinNoDuplicate(UPLOADS_BASE, s);
  }

  // If Cloudinary base is provided, use that for bare filenames
  if (VITE_CLOUDINARY_BASE) {
    // Cloudinary base might be like https://res.cloudinary.com/name/image/upload
    return joinNoDuplicate(VITE_CLOUDINARY_BASE, s);
  }

  // Last fallback: assume uploads path on current origin
  return joinNoDuplicate(window.location.origin.replace(/\/\/+$/, ""), `/uploads/${s}`);
}

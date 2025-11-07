// client/src/utils/image.js
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";
const PLACEHOLDER = "/placeholder.png";

/**
 * resolveImageSrc(candidate)
 * Accepts:
 * - absolute URLs (http(s)...) -> returned as-is
 * - data: or blob: -> returned as-is
 * - server paths like "/uploads/..." -> prefixed with API_BASE
 * - relative paths "uploads/..." or filenames "foo.jpg" -> mapped to API_BASE/uploads/...
 * - objects like { url }, { path }, { filename }, { file: { url } } -> resolved recursively
 * - Windows absolute paths (C:\...) -> extracts filename and maps to /uploads/<filename>
 *
 * Returns an absolute URL string or null.
 */
export function resolveImageSrc(candidate) {
  if (!candidate) return null;

  // strings
  if (typeof candidate === "string") {
    let s = candidate.trim();
    if (!s) return null;

    // already an absolute URL / data or blob
    if (/^https?:\/\//i.test(s) || /^data:/i.test(s) || /^blob:/i.test(s)) {
      return s;
    }

    // windows path -> extract filename
    if (/^[a-zA-Z]:[\\/]/.test(s)) {
      const parts = s.split(/[\\/]/);
      const fn = parts.pop();
      if (fn) return `${API_BASE}/uploads/${encodeURIComponent(fn)}`;
      return null;
    }

    // strip common prefixes
    s = s.replace(/^public[\\/]+/i, "");
    s = s.replace(/^[.][\\/]+/, "");

    // leading slash -> server-relative
    if (s.startsWith("/")) {
      return `${API_BASE}${s}`;
    }

    // uploads/... -> prefix API_BASE
    if (/^uploads[\\/]/i.test(s) || s.startsWith("uploads/")) {
      return `${API_BASE}/${s.replace(/^[\\/]+/, "")}`.replace(/\\/g, "/");
    }

    // filename like foo.jpg -> assume uploads
    if (/\.\w{2,6}$/.test(s)) {
      return `${API_BASE}/uploads/${s.replace(/^[\\/]+/, "")}`.replace(
        /\\/g,
        "/"
      );
    }

    // fallback try prefix API_BASE
    return `${API_BASE}/${s}`.replace(/\\/g, "/");
  }

  // object shapes
  if (typeof candidate === "object") {
    if (candidate.url && typeof candidate.url === "string")
      return resolveImageSrc(candidate.url);
    if (candidate.path && typeof candidate.path === "string")
      return resolveImageSrc(candidate.path);
    if (candidate.filename && typeof candidate.filename === "string")
      return resolveImageSrc(`/uploads/${candidate.filename}`);
    if (candidate.file && typeof candidate.file === "object")
      return resolveImageSrc(candidate.file.url || candidate.file.path);
  }

  return null;
}

export const PLACEHOLDER_IMAGE = PLACEHOLDER;

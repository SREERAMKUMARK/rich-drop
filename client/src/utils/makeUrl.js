// client/src/utils/makeUrl.js
// Robust URL builder that supports:
//  - full absolute URLs (returned unchanged)
//  - Cloudinary public IDs (e.g. "products/abc123") resolved via VITE_CLOUDINARY_BASE
//  - /uploads/... or uploads/... resolved to VITE_UPLOADS_BASE or current origin
//  - bare filenames -> /uploads/<file> on current origin (fallback)

const VITE_API_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_API_BASE) || "";
const VITE_UPLOADS_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_UPLOADS_BASE) || "";
const VITE_CLOUDINARY_BASE =
  (import.meta && import.meta.env && import.meta.env.VITE_CLOUDINARY_BASE) || "";

/* normalize */
const API_BASE = VITE_API_BASE ? VITE_API_BASE.replace(/\/+$/, "") : "";
const UPLOADS_BASE = VITE_UPLOADS_BASE ? VITE_UPLOADS_BASE.replace(/\/+$/, "") : (API_BASE ? `${API_BASE}/uploads` : "");
const CLOUDINARY_BASE = VITE_CLOUDINARY_BASE ? VITE_CLOUDINARY_BASE.replace(/\/+$/, "") : "";

function joinNoDup(a, b) {
  if (!a) return b;
  const A = String(a).replace(/\/+$/, "");
  const B = String(b).replace(/^\/+/, "");
  return `${A}/${B}`;
}

export default function makeUrl(u) {
  if (!u) return "/placeholder.png";
  const s = String(u).trim();
  if (!s) return "/placeholder.png";

  // 1) Absolute URL or protocol-relative -> return as-is
  if (/^(https?:)?\/\//i.test(s)) {
    const out = s.startsWith("//") ? window.location.protocol + s : s;
    console.debug("[makeUrl] absolute ->", s, "=>", out);
    return out;
  }

  // 2) If the string contains 'res.cloudinary.com' anywhere, treat as absolute (defensive)
  if (/res\.cloudinary\.com/i.test(s)) {
    console.debug("[makeUrl] contains cloudinary host ->", s);
    return s;
  }

  // 3) Leading slash paths
  if (s.startsWith("/")) {
    // /uploads/... -> prefer UPLOADS_BASE if configured
    if (s.startsWith("/uploads/")) {
      if (UPLOADS_BASE) {
        const uploadsNoSlash = UPLOADS_BASE.replace(/\/+$/, "");
        if (uploadsNoSlash.toLowerCase().endsWith("/uploads")) {
          const out = uploadsNoSlash + s.replace(/^\/uploads/, "");
          console.debug("[makeUrl] /uploads + UPLOADS_BASE ->", s, "=>", out);
          return out;
        }
        const out = uploadsNoSlash + s;
        console.debug("[makeUrl] /uploads + UPLOADS_BASE ->", s, "=>", out);
        return out;
      }
      const out = window.location.origin.replace(/\/+$/, "") + s;
      console.debug("[makeUrl] /uploads fallback to origin ->", s, "=>", out);
      return out;
    }

    // other absolute path -> prefer API_BASE then origin
    if (API_BASE) {
      const out = API_BASE.replace(/\/+$/, "") + s;
      console.debug("[makeUrl] absolute path + API_BASE ->", s, "=>", out);
      return out;
    }
    const out = window.location.origin.replace(/\/+$/, "") + s;
    console.debug("[makeUrl] absolute path fallback origin ->", s, "=>", out);
    return out;
  }

  // 4) starts with "uploads/..."
  if (s.startsWith("uploads/")) {
    const normalized = `/${s}`;
    if (UPLOADS_BASE) {
      const uploadsNoSlash = UPLOADS_BASE.replace(/\/+$/, "");
      if (uploadsNoSlash.toLowerCase().endsWith("/uploads")) {
        const out = uploadsNoSlash + normalized.replace(/^\/uploads/, "");
        console.debug("[makeUrl] uploads/ + UPLOADS_BASE ->", s, "=>", out);
        return out;
      }
      const out = uploadsNoSlash + normalized;
      console.debug("[makeUrl] uploads/ + UPLOADS_BASE ->", s, "=>", out);
      return out;
    }
    const out = window.location.origin.replace(/\/+$/, "") + normalized;
    console.debug("[makeUrl] uploads/ fallback origin ->", s, "=>", out);
    return out;
  }

  // 5) Now handle Cloudinary public IDs or bare filenames:
  // Heuristics:
  //  - Cloudinary public id often contains a folder like "products/..." but NO protocol/host.
  //  - If CLOUDINARY_BASE is configured, prefer it for strings containing a slash or without extension.
  const looksLikeCloudinaryPublicId = CLOUDINARY_BASE && /^[a-z0-9_\-\/]+(\.[a-z0-9]+)?$/i.test(s);

  if (looksLikeCloudinaryPublicId) {
    const out = joinNoDup(CLOUDINARY_BASE, s);
    console.debug("[makeUrl] treat as cloudinary public id ->", s, "=>", out);
    return out;
  }

  // 6) Bare filename or other -> prefer UPLOADS_BASE then CLOUDINARY then origin/uploads
  if (UPLOADS_BASE) {
    const out = joinNoDup(UPLOADS_BASE, s);
    console.debug("[makeUrl] bare -> using UPLOADS_BASE ->", s, "=>", out);
    return out;
  }

  if (CLOUDINARY_BASE) {
    const out = joinNoDup(CLOUDINARY_BASE, s);
    console.debug("[makeUrl] bare -> using CLOUDINARY_BASE ->", s, "=>", out);
    return out;
  }

  const out = joinNoDup(window.location.origin.replace(/\/+$/, ""), `/uploads/${s}`);
  console.debug("[makeUrl] final fallback ->", s, "=>", out);
  return out;
}

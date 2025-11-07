// client/src/utils/media.js
export function normalizeImageUrl(img) {
  if (!img) return null;
  const s = String(img);
  // already absolute
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  // leading slash: treat as origin-relative (e.g. "/uploads/abc.jpg")
  if (s.startsWith("/")) {
    const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";
    try {
      const u = new URL(API_BASE);
      return `${u.origin}${s}`;
    } catch (e) {
      return `${API_BASE.replace(/\/$/, "")}${s}`;
    }
  }
  // no leading slash => treat as relative to API host (uploads/abc.jpg)
  const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";
  return `${API_BASE.replace(/\/$/, "")}/${s.replace(/^\/+/, "")}`;
}

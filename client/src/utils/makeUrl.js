// client/src/utils/makeUrl.js
// FINAL FIX — Works for Cloudinary, uploads folder, fallback local images.

export default function makeUrl(u) {
  if (!u) return "/placeholder.png";

  const s = String(u).trim();
  if (!s) return "/placeholder.png";

  // 1️⃣ Cloudinary OR any absolute URL → RETURN AS IT IS
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return window.location.protocol + s;
    return s;
  }

  // 2️⃣ /uploads/... (server local uploads)
  if (s.startsWith("/uploads/")) {
    return `${window.location.origin}${s}`;
  }

  // 3️⃣ uploads/... (no leading slash)
  if (s.startsWith("uploads/")) {
    return `${window.location.origin}/${s}`;
  }

  // 4️⃣ Bare filename → assume local uploads folder
  return `${window.location.origin}/uploads/${s}`;
}

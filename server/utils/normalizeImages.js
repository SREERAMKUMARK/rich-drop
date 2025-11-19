const path = require("path");

function toPublic(u) {
  if (!u) return null;
  const s = String(u).trim();

  // Already correct
  if (s.startsWith("/uploads/")) return s;

  // Fix localhost absolute URLs
  if (/^https?:\/\/localhost/i.test(s) || /^https?:\/\/127.0.0.1/i.test(s)) {
    return "/uploads/products/" + path.basename(s);
  }

  // Fix production absolute URLs
  if (s.includes("/uploads/")) {
    return s.substring(s.indexOf("/uploads/"));
  }

  // If it's a filename
  return "/uploads/products/" + path.basename(s);
}

function normalizeProduct(p) {
  if (!p) return p;

  const out = { ...p };

  if (Array.isArray(out.images)) {
    out.images = out.images.map(toPublic);
  }

  if (out.image) {
    out.image = toPublic(out.image);
  }

  return out;
}

module.exports = { normalizeProduct };

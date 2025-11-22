// utils/normalizeProduct.js
const path = require("path");

/**
 * toPublic(u)
 * - Keeps Cloudinary / external absolute URLs exactly as they are
 * - Keeps '/uploads/...'
 * - Normalizes 'uploads/...'
 * - Converts bare filenames → '/uploads/products/<basename>'
 */
function toPublic(u) {
  if (!u) return null;
  const s = String(u).trim();

  // 1) Absolute URL (Cloudinary, CDN, external): KEEP AS-IS
  if (/^(https?:)?\/\//i.test(s)) {
    // If protocol-relative (//), prepend https
    if (s.startsWith("//")) return "https:" + s;
    return s;
  }

  // 2) Already a correct server uploads path
  if (s.startsWith("/uploads/")) return s;

  // 3) Missing leading slash (uploads/...)
  if (s.startsWith("uploads/")) return "/" + s;

  // 4) Bare filename → treat as local upload
  return "/uploads/products/" + path.basename(s);
}

/**
 * normalizeProduct – apply toPublic() to product.image & product.images
 */
function normalizeProduct(p) {
  if (!p) return p;
  const out = { ...p };

  if (Array.isArray(out.images)) {
    out.images = out.images.map((u) => toPublic(u));
  }

  if (out.image) {
    out.image = toPublic(out.image);
  }

  return out;
}

module.exports = { toPublic, normalizeProduct };

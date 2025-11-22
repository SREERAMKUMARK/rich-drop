// server-side helper - preserve absolute Cloudinary/S3 URLs
function normalizeImage(u) {
  if (!u) return u;
  const s = String(u).trim();
  if (s === "") return s;

  // If already an absolute URL, keep it (but still defend against localhost->uploads behavior)
  if (/^https?:\/\//i.test(s) || /^\/\//.test(s)) {
    // If it's a localhost URL you might still want to convert (optional)
    if (/^https?:\/\/localhost/i.test(s) || /^https?:\/\/127\.0\.0\.1/i.test(s)) {
      // local uploads served by your server -> convert to /uploads/products/<basename>
      const basename = path.basename(s);
      return `/uploads/products/${basename}`;
    }

    // If the URL is a Cloudinary, S3, or other external CDN URL -> return AS-IS
    // Optionally check S3_BASE env if you use S3
    const host = (() => {
      try { return new URL(s).hostname.toLowerCase(); } catch (e) { return ""; }
    })();

    const isCloudinary = host.includes("cloudinary.com");
    const isS3 = !!(process.env.S3_BASE_URL && s.indexOf(process.env.S3_BASE_URL) === 0);
    if (isCloudinary || isS3 || host) {
      // keep the full absolute URL
      return s;
    }

    // default fallback: keep s (safer than converting to /uploads)
    return s;
  }

  // If it starts with /uploads/ already, leave it unchanged
  if (s.startsWith("/uploads/")) return s;

  // If bare filename or "uploads/..." -> map to /uploads/products/<basename>
  if (s.startsWith("uploads/")) return `/${s.replace(/^\/+/, "")}`;
  return `/uploads/products/${path.basename(s)}`;
}

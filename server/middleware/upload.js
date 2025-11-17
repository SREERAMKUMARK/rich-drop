// server/middleware/upload.js
const path = require("path");
const fs = require("fs");
const multer = require("multer");

// ensure uploads dir exists
const UPLOADS_DIR = path.join(__dirname, "..", "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// safe filename: timestamp + sanitized original name
function safeName(original) {
  const name = original.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_\-\.]/g, "");
  const stamp = Date.now();
  return `${stamp}_${name}`;
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename: function (req, file, cb) {
    cb(null, safeName(file.originalname));
  },
});

function fileFilter(req, file, cb) {
  // allow images (png/jpg/jpeg/gif/webp/svg) and common types; reject others
  const allowed = /^(image\/jpeg|image\/png|image\/gif|image\/webp|image\/svg\+xml|image\/avif)$/i;
  if (allowed.test(file.mimetype)) cb(null, true);
  else cb(new Error("Only image files are allowed"), false);
}

const upload = multer({ storage, fileFilter, limits: { fileSize: 6 * 1024 * 1024 } }); // 6MB

module.exports = {
  upload,
  UPLOADS_DIR,
};

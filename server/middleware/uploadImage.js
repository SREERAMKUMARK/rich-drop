// server/middleware/uploadImage.js
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const dst = path.join(__dirname, "..", "uploads", "payment_screenshots");
if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, dst),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + "-" + Math.random().toString(36).slice(2, 9) + ext);
  },
});

function fileFilter(req, file, cb) {
  if (!file.mimetype.startsWith("image/"))
    return cb(new Error("Only image files allowed"), false);
  cb(null, true);
}

const upload = multer({
  storage,
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter,
});

module.exports = upload;

// server/middleware/multerSafe.js
const multer = require("multer");

/**
 * Use memoryStorage because payments.js reads file buffer directly
 * and writes it manually with fs.writeFileSync.
 */
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
});

module.exports = upload;

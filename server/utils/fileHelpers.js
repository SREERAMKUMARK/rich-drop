// server/utils/fileHelpers.js
const path = require("path");

/**
 * Generate a safe filename (no spaces or special chars)
 * - removes illegal filesystem characters
 * - ensures unique filename by appending timestamp if needed
 * @param {string} original - original filename
 * @param {string} ext - forced extension (optional)
 * @returns {string} safe filename string
 */
function makeSafeFilename(original, ext = "") {
  try {
    const base = path.basename(original, path.extname(original));
    const safeBase = base
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/_+/g, "_")
      .toLowerCase();
    const safeExt = ext || path.extname(original) || "";
    const timestamp = Date.now();
    return `${safeBase}_${timestamp}${safeExt}`;
  } catch {
    return `file_${Date.now()}${ext || ""}`;
  }
}

module.exports = { makeSafeFilename };

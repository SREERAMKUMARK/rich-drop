// server/routes/payments.js
const express = require("express");
const fs = require("fs");
const path = require("path");
const router = express.Router();
const upload = require("../middleware/multerSafe");
const Payment = require("../models/Payment");
const Order = require("../models/Order");
const { makeSafeFilename } = require("../utils/fileHelpers");
const FileType = require("file-type");

/**
 * detectMimeFromBuffer - wraps file-type detection
 * returns result from FileType.fromBuffer or null on failure
 */
async function detectMimeFromBuffer(buffer) {
  try {
    return await FileType.fromBuffer(buffer);
  } catch (e) {
    return null;
  }
}

/**
 * POST /api/payments
 * multipart/form-data: screenshot (file), orderId, amount, method
 *
 * Behavior:
 *  - requires orderId and that the order exists on server
 *  - saves screenshot file to /uploads/payments (if provided)
 *  - creates Payment with status "pending" (admin must approve)
 *  - emits admin:payment:changed and payment:updated (to the user room) via socket.io
 */
router.post("/", upload.single("screenshot"), async (req, res) => {
  try {
    const user = req.user || null;
    const { orderId, amount, method } = req.body;

    if (!orderId) return res.status(400).json({ error: "orderId required" });

    // Ensure order exists (expects a real MongoDB ObjectId)
    const order = await Order.findById(orderId).lean();
    if (!order) return res.status(404).json({ error: "Order not found" });

    // Save screenshot safely if provided
    let screenshotUrl = null;
    if (req.file && req.file.buffer) {
      // Try robust mime detection
      const info = await detectMimeFromBuffer(req.file.buffer);

      // Accept a slightly broader set of common image mimes and fall back to the uploaded mimetype
      const allowed = new Set([
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/jpg",
        "image/pjpeg", // common browser variant
        "image/x-png",
      ]);

      // prefer binary-detected mime, otherwise fallback to req.file.mimetype
      const detectedMime = (info && info.mime) || req.file.mimetype || null;

      if (!detectedMime || !allowed.has(detectedMime.toLowerCase())) {
        console.warn(
          "[payments] upload rejected due to mime:",
          detectedMime,
          "file-mimetype:",
          req.file.mimetype,
          "file-originalname:",
          req.file.originalname
        );
        return res.status(400).json({
          error:
            "Invalid or unsupported image type. Please upload PNG/JPG/WebP.",
        });
      }

      // determine extension: prefer file-type ext, otherwise derive from mimetype or original name
      let ext = info && info.ext ? `.${info.ext}` : "";
      if (!ext && detectedMime) {
        // common mapping fallback
        if (detectedMime.includes("jpeg") || detectedMime.includes("jpg"))
          ext = ".jpg";
        else if (detectedMime.includes("png")) ext = ".png";
        else if (detectedMime.includes("webp")) ext = ".webp";
      }
      // as a last fallback use original extension
      if (!ext) {
        const origExt = path.extname(req.file.originalname || "");
        ext = origExt || "";
      }

      const filename = makeSafeFilename(
        req.file.originalname || `screenshot${ext || ""}`,
        ext
      );

      const uploadsDir = path.join(__dirname, "..", "uploads", "payments");
      fs.mkdirSync(uploadsDir, { recursive: true });
      const dest = path.join(uploadsDir, filename);

      // Write file (sync to keep race simple). In high-load apps use async with queue.
      fs.writeFileSync(dest, req.file.buffer, { flag: "w" });

      screenshotUrl = `/uploads/payments/${filename}`;
    }

    // Create payment with pending status so admin must approve
    const payment = new Payment({
      orderId: order._id,
      userId: order.user || (user && (user.id || user._id)) || null,
      amount: Number(amount || order.total || 0),
      method: method || "upi",
      screenshotUrl,
      status: "pending",
    });

    await payment.save();

    // Emit real-time events (plain object)
    const io = req.app.get("io");
    const plainPayment = payment.toObject ? payment.toObject() : payment;
    if (io) {
      try {
        // notify admins (so admin UI updates)
        io.to("admins").emit("admin:payment:changed", {
          payment: plainPayment,
        });
        // notify owning user room
        if (plainPayment.userId) {
          io.to(`user_${plainPayment.userId}`).emit(
            "payment:updated",
            plainPayment
          );
        }
      } catch (e) {
        console.warn("[payments] socket emit failed:", e && e.message);
      }
    }

    return res.json({ ok: true, payment: plainPayment });
  } catch (err) {
    console.error("Create payment error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

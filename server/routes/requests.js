const express = require("express");
const path = require("path");
const router = express.Router();
const mongoose = require("mongoose");

const RequestModel = require(path.join(__dirname, "..", "models", "Request"));

// ✅ Middleware to ensure authentication (optionalAuth was mounted globally in index.js)
function requireAuth(req, res, next) {
  if (!req.user || !req.user.id) {
    return res.status(401).json({ error: "Authentication required" });
  }
  next();
}

/**
 * GET /api/requests
 * Admin: List all customer requests (with pagination)
 */
router.get("/", async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Number(req.query.limit) || 50);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.status) filter.status = req.query.status;

    const [items, total] = await Promise.all([
      RequestModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      RequestModel.countDocuments(filter),
    ]);

    res.json({ items, meta: { page, limit, total } });
  } catch (err) {
    console.error("GET /api/requests error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * POST /api/requests
 * Public or authenticated: Submit a new customer request
 */
router.post("/", async (req, res) => {
  try {
    const ip =
      req.ip ||
      req.headers["x-forwarded-for"] ||
      (req.connection && req.connection.remoteAddress) ||
      null;

    const doc = new RequestModel({
      name: req.body.name,
      email: req.body.email,
      phone: req.body.phone,
      type: req.body.type || "general",
      message: req.body.message,
      source: req.body.source || "web",
      ip,
      userId: req.user?._id || null,
    });

    await doc.save();

    // ✅ Real-time: notify all admins
    try {
      const io = req.app.get("io");
      if (io) io.to("admins").emit("admin:request:created", doc);
    } catch (e) {
      console.warn("Socket emit admin:request:created failed:", e.message);
    }

    res.status(201).json({ ok: true, request: doc });
  } catch (err) {
    console.error("POST /api/requests error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * GET /api/requests/mine
 * Authenticated users: view their own requests
 */
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;
    const items = await RequestModel.find({ userId })
      .sort({ createdAt: -1 })
      .lean();
    res.json(items);
  } catch (err) {
    console.error("GET /api/requests/mine error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * GET /api/requests/:id
 * Fetch a single request (public or own)
 */
router.get("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ error: "Invalid ID" });

    const doc = await RequestModel.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ error: "Not found" });

    // Hide internal notes for public users
    if (!req.user || (doc.userId && String(doc.userId) !== String(req.user.id)))
      delete doc.notes;

    res.json(doc);
  } catch (err) {
    console.error("GET /api/requests/:id error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * PUT /api/requests/:id/status
 * Admin: Update request status (pending, in-progress, resolved)
 */
router.put("/:id/status", async (req, res) => {
  try {
    const status = req.body.status;
    if (!["pending", "in-progress", "resolved"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const doc = await RequestModel.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    ).lean();
    if (!doc) return res.status(404).json({ error: "Not found" });

    try {
      const io = req.app.get("io");
      if (io) {
        io.to("admins").emit("admin:request:updated", doc);
        if (doc.userId)
          io.to(`user_${doc.userId}`).emit("request:updated", doc);
      }
    } catch (e) {
      console.warn("emit request:updated failed", e.message);
    }

    res.json(doc);
  } catch (err) {
    console.error("PUT /api/requests/:id/status error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * POST /api/requests/:id/reply
 * Admin: add a reply message to a request
 */
router.post("/:id/reply", async (req, res) => {
  try {
    const message = req.body.message || req.body.text;
    if (!message) return res.status(400).json({ error: "Message required" });

    const update = {
      $push: { replies: { message, createdAt: new Date() } },
    };
    const doc = await RequestModel.findByIdAndUpdate(req.params.id, update, {
      new: true,
    }).lean();

    if (!doc) return res.status(404).json({ error: "Not found" });

    try {
      const io = req.app.get("io");
      if (io) {
        io.to("admins").emit("admin:request:updated", doc);
        if (doc.userId)
          io.to(`user_${doc.userId}`).emit("request:updated", doc);
      }
    } catch (e) {
      console.warn("emit reply update failed", e.message);
    }

    res.json(doc);
  } catch (err) {
    console.error("POST /api/requests/:id/reply error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * POST /api/requests/:id/notes
 * Admin: add internal notes (not shown to customers)
 */
router.post("/:id/notes", async (req, res) => {
  try {
    const note = req.body.note || req.body.text;
    if (!note) return res.status(400).json({ error: "Note required" });

    const update = {
      $push: { notes: { note, createdAt: new Date() } },
    };
    const doc = await RequestModel.findByIdAndUpdate(req.params.id, update, {
      new: true,
    }).lean();

    if (!doc) return res.status(404).json({ error: "Not found" });

    try {
      const io = req.app.get("io");
      if (io) io.to("admins").emit("admin:request:updated", doc);
    } catch (e) {
      console.warn("emit note update failed", e.message);
    }

    res.json(doc);
  } catch (err) {
    console.error("POST /api/requests/:id/notes error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

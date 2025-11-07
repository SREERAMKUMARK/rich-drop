// server/routes/admin/users.js
const express = require("express");
const router = express.Router();
const path = require("path");

// adminOnly middleware - expects you already have it in server/middleware/adminOnly.js
let adminOnly;
try {
  adminOnly = require("../../middleware/adminOnly");
} catch (e) {
  // fallback to no-op if missing (development), but strongly recommend using adminOnly in production
  adminOnly = (req, res, next) => next();
}

const Customer = require("../../models/Customer");

// GET /api/admin/users
router.get("/", adminOnly, async (req, res) => {
  try {
    const users = await Customer.find({}).select("-password").lean();
    return res.json(users || []);
  } catch (err) {
    console.error("GET /api/admin/users error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/users/:id/toggle-admin
router.post("/:id/toggle-admin", adminOnly, async (req, res) => {
  try {
    const id = req.params.id;
    const user = await Customer.findById(id);
    if (!user) return res.status(404).json({ error: "User not found" });

    user.role = user.role === "admin" ? "user" : "admin";
    await user.save();

    const io = req.app.get("io");
    const plain = user.toObject ? user.toObject() : user;
    if (io)
      io.to("admins").emit("admin:user:changed", {
        action: "updated",
        user: plain,
      });

    return res.json({ ok: true, user: plain });
  } catch (err) {
    console.error("Toggle admin error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// DELETE /api/admin/users/:id
router.delete("/:id", adminOnly, async (req, res) => {
  try {
    const id = req.params.id;
    const user = await Customer.findById(id);
    if (!user) return res.status(404).json({ error: "User not found" });

    // Do not allow deleting the currently-authenticated admin accidentally
    if (req.user && req.user._id && String(req.user._id) === String(id)) {
      return res
        .status(400)
        .json({ error: "Cannot delete the currently authenticated admin" });
    }

    await Customer.deleteOne({ _id: id });

    const io = req.app.get("io");
    if (io)
      io.to("admins").emit("admin:user:changed", {
        action: "removed",
        user: { _id: id },
      });

    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/users/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

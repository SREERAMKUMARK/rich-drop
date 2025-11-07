// server/routes/addressRoutes.js
const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";

/**
 * authMiddleware
 * - reads token from cookie `token` (set by /api/auth/login)
 * - or from Authorization: Bearer <token>
 */
function authMiddleware(req, res, next) {
  const token =
    req.cookies?.token ||
    (req.header("Authorization")
      ? req.header("Authorization").replace("Bearer ", "")
      : null);

  if (!token) return res.status(401).json({ error: "Not authenticated" });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    console.warn("authMiddleware error:", err && err.message);
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * GET /api/addresses
 * Return addresses array for authenticated user
 */
router.get("/", authMiddleware, async (req, res) => {
  try {
    const user = await Customer.findById(req.user.id).select("addresses");
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user.addresses || []);
  } catch (err) {
    console.error("GET /api/addresses error:", err);
    res.status(500).json({ error: "Failed to fetch addresses" });
  }
});

/**
 * POST /api/addresses
 * Create a new address (body: { label, line1, city, state, pincode, phone })
 */
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { label, line1, city, state, pincode, phone } = req.body;
    if (!line1 || !city || !state || !pincode || !phone) {
      return res
        .status(400)
        .json({ error: "line1, city, state, pincode and phone are required" });
    }

    const user = await Customer.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const newAddr = { label: label || "", line1, city, state, pincode, phone };
    user.addresses.push(newAddr);
    await user.save();

    // return the added address (mongoose subdoc includes _id)
    res.json(user.addresses[user.addresses.length - 1]);
  } catch (err) {
    console.error("POST /api/addresses error:", err);
    res.status(500).json({ error: "Failed to add address" });
  }
});

/**
 * PUT /api/addresses/:id
 * Update address subdocument
 */
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const user = await Customer.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const addr = user.addresses.id(id);
    if (!addr) return res.status(404).json({ error: "Address not found" });

    // Update fields
    Object.keys(updates).forEach((k) => {
      addr[k] = updates[k];
    });

    await user.save();
    res.json(addr);
  } catch (err) {
    console.error("PUT /api/addresses/:id error:", err);
    res.status(500).json({ error: "Failed to update address" });
  }
});

/**
 * DELETE /api/addresses/:id
 */
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await Customer.findById(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    user.addresses = user.addresses.filter((a) => a._id.toString() !== id);
    await user.save();

    res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/addresses/:id error:", err);
    res.status(500).json({ error: "Failed to delete address" });
  }
});

module.exports = router;

// server/routes/profile.js
const express = require("express");
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer");
const router = express.Router();
const path = require("path");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";

// Helper to get payload (id) from cookie or Authorization header
function getPayloadFromReq(req) {
  const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
  const authHeader = req.header("Authorization");
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const token = cookieToken || headerToken;
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return payload;
  } catch (err) {
    return null;
  }
}

// POST /update-profile
router.post("/update-profile", async (req, res) => {
  try {
    const payload = getPayloadFromReq(req);
    if (!payload) return res.status(401).json({ error: "Not authenticated" });

    const { name, email, phone } = req.body;
    const update = {};
    if (typeof name === "string") update.name = name;
    if (typeof email === "string") update.email = email.toLowerCase();
    if (typeof phone === "string") update.phone = phone;

    const user = await Customer.findByIdAndUpdate(payload.id, update, {
      new: true,
    }).lean();

    if (!user) return res.status(404).json({ error: "User not found" });
    if (user.password) delete user.password;
    return res.json(user);
  } catch (err) {
    console.error("update-profile error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /addresses
router.get("/api/addresses", async (req, res) => {
  try {
    const payload = getPayloadFromReq(req);
    if (!payload) return res.status(401).json({ error: "Not authenticated" });

    const user = await Customer.findById(payload.id).lean();
    if (!user) return res.status(404).json({ error: "User not found" });

    return res.json(Array.isArray(user.addresses) ? user.addresses : []);
  } catch (err) {
    console.error("GET /api/addresses error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// POST /api/addresses  (create)
router.post("/api/addresses", async (req, res) => {
  try {
    const payload = getPayloadFromReq(req);
    if (!payload) return res.status(401).json({ error: "Not authenticated" });

    const { label, line1, city, state, pincode, phone } = req.body;
    if (!line1 || !city || !state || !pincode || !phone) {
      return res.status(400).json({ error: "Missing required address fields" });
    }

    const user = await Customer.findById(payload.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const addr = {
      label: label || "",
      line1,
      city,
      state,
      pincode,
      phone,
    };

    user.addresses = user.addresses || [];
    user.addresses.push(addr);
    await user.save();

    // return created address (last)
    const created = user.addresses[user.addresses.length - 1];
    return res.json(created);
  } catch (err) {
    console.error("POST /api/addresses error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// PUT /api/addresses/:id  (update)
router.put("/api/addresses/:id", async (req, res) => {
  try {
    const payload = getPayloadFromReq(req);
    if (!payload) return res.status(401).json({ error: "Not authenticated" });

    const addrId = req.params.id;
    const { label, line1, city, state, pincode, phone } = req.body;

    const user = await Customer.findById(payload.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    const idx = user.addresses.findIndex(
      (a) => a._id && a._id.toString() === addrId
    );
    if (idx === -1) return res.status(404).json({ error: "Address not found" });

    if (label !== undefined) user.addresses[idx].label = label;
    if (line1 !== undefined) user.addresses[idx].line1 = line1;
    if (city !== undefined) user.addresses[idx].city = city;
    if (state !== undefined) user.addresses[idx].state = state;
    if (pincode !== undefined) user.addresses[idx].pincode = pincode;
    if (phone !== undefined) user.addresses[idx].phone = phone;

    await user.save();
    return res.json(user.addresses[idx]);
  } catch (err) {
    console.error("PUT /api/addresses/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// DELETE /api/addresses/:id
router.delete("/api/addresses/:id", async (req, res) => {
  try {
    const payload = getPayloadFromReq(req);
    if (!payload) return res.status(401).json({ error: "Not authenticated" });

    const addrId = req.params.id;
    const user = await Customer.findById(payload.id);
    if (!user) return res.status(404).json({ error: "User not found" });

    user.addresses = user.addresses || [];
    const before = user.addresses.length;
    user.addresses = user.addresses.filter(
      (a) => !(a._id && a._id.toString() === addrId)
    );
    if (user.addresses.length === before)
      return res.status(404).json({ error: "Address not found" });

    await user.save();
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/addresses/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

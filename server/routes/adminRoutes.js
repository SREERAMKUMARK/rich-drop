// server/routes/adminRoutes.js
const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer");
const Order = require("../models/Order"); // adjust path/name if you have an order model
const Product = require("../models/Product"); // adjust as needed
const path = require("path");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";

// helper to extract token (reuse same logic as auth route)
function extractToken(req) {
  const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
  const authHeader = req.header("Authorization");
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  return cookieToken || headerToken || null;
}

async function adminOnly(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });
    const payload = jwt.verify(token, JWT_SECRET);
    // payload.role should be present (set by login/register)
    if (!payload || payload.role !== "admin")
      return res.status(403).json({ error: "Admin only" });
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid/expired token" });
  }
}

/**
 * Admin routes:
 *  GET    /api/admin/users           - list users (with pagination/filter)
 *  PATCH  /api/admin/users/:id       - update user (ban, role change)
 *  GET    /api/admin/orders          - list orders
 *  PATCH  /api/admin/orders/:id      - update order status
 *  GET    /api/admin/payments        - list payments waiting for manual review
 *  POST   /api/admin/payments/:id/approve  - approve payment
 *  POST   /api/admin/payments/:id/reject   - reject payment (with note)
 *  CRUD   /api/admin/products        - product management (create/update/delete)
 */

// ------------------- users -------------------
router.get("/users", adminOnly, async (req, res) => {
  try {
    const { q, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (q) {
      filter.$or = [
        { name: new RegExp(q, "i") },
        { email: new RegExp(q, "i") },
      ];
    }
    const users = await Customer.find(filter)
      .select("-password")
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .lean();
    const total = await Customer.countDocuments(filter);
    res.json({ users, total });
  } catch (err) {
    console.error("admin/users err", err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/users/:id", adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    // Only allow specific fields to be changed by admin
    const allowed = ["role", "banned", "name", "email", "phone"];
    const payload = {};
    allowed.forEach((k) => {
      if (k in updates) payload[k] = updates[k];
    });
    const updated = await Customer.findByIdAndUpdate(id, payload, {
      new: true,
      runValidators: true,
    }).select("-password");
    if (!updated) return res.status(404).json({ error: "User not found" });
    // notify via socket
    const io = req.app.get("io");
    if (io) io.to(`user_${id}`).emit("account.updated", { user: updated });
    res.json({ ok: true, user: updated });
  } catch (err) {
    console.error("admin/patch user", err);
    res.status(500).json({ error: "Failed to update user" });
  }
});

// ------------------- orders -------------------
// Adjust Order model path & schema to your app
router.get("/orders", adminOnly, async (req, res) => {
  try {
    const { status, page = 1, limit = 50 } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .lean();
    const total = await Order.countDocuments(filter);
    res.json({ orders, total });
  } catch (err) {
    console.error("admin/orders err", err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/orders/:id", adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, tracking } = req.body;
    const upd = {};
    if (status) upd.status = status;
    if (tracking) upd.tracking = tracking;
    const updated = await Order.findByIdAndUpdate(id, upd, {
      new: true,
      runValidators: true,
    }).lean();
    if (!updated) return res.status(404).json({ error: "Order not found" });
    // notify user
    const io = req.app.get("io");
    if (io && updated.userId)
      io.to(`user_${updated.userId}`).emit("order.updated", updated);
    res.json({ ok: true, order: updated });
  } catch (err) {
    console.error("admin/patch order", err);
    res.status(500).json({ error: "Failed to update order" });
  }
});

// ------------------- payments manual review -------------------
// We expect payments to be stored in an Orders collection or a Payments collection
// For example: order.paymentProof (filename / URL) and order.paymentStatus = 'pending'|'approved'|'rejected'
router.get("/payments", adminOnly, async (req, res) => {
  try {
    // Get orders with pending payment proof
    const payments = await Order.find({ "payment.status": "pending" })
      .select("userId payment items total createdAt")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ payments });
  } catch (err) {
    console.error("admin/payments err", err);
    res.status(500).json({ error: "Server error" });
  }
});

// Approve payment: mark order payment status and optionally mark order paid
router.post("/payments/:orderId/approve", adminOnly, async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    order.payment.status = "approved";
    order.payment.reviewedBy = req.user.id;
    order.payment.reviewedAt = new Date();
    order.status = "paid"; // or next status in your flow
    await order.save();

    // notify user by socket
    const io = req.app.get("io");
    if (io && order.userId)
      io.to(`user_${order.userId}`).emit("payment.approved", { orderId });

    res.json({ ok: true, order });
  } catch (err) {
    console.error("admin/approve payment", err);
    res.status(500).json({ error: "Failed to approve payment" });
  }
});

router.post("/payments/:orderId/reject", adminOnly, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { reason } = req.body;
    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ error: "Order not found" });
    order.payment.status = "rejected";
    order.payment.reviewedBy = req.user.id;
    order.payment.reviewedAt = new Date();
    order.payment.rejectionReason = reason || "Rejected by admin";
    await order.save();

    const io = req.app.get("io");
    if (io && order.userId)
      io.to(`user_${order.userId}`).emit("payment.rejected", {
        orderId,
        reason,
      });

    res.json({ ok: true, order });
  } catch (err) {
    console.error("admin/reject payment", err);
    res.status(500).json({ error: "Failed to reject payment" });
  }
});

// ------------------- products CRUD -------------------
router.post("/products", adminOnly, async (req, res) => {
  try {
    const payload = req.body;
    const p = new Product(payload);
    await p.save();
    // notify clients that product added
    const io = req.app.get("io");
    if (io) (function(){ const io = (req && req.app && req.app.get('io')) || (typeof req !== 'undefined' && req && req.app && req.app.get('io')); const userId = req.user && (req.user.id || req.user._id) || (typeof p !== 'undefined' && p && p.userId); if (io && userId) { io.to(`user_${userId}`).emit("product.created", p); } })();
    res.status(201).json({ ok: true, product: p });
  } catch (err) {
    console.error("admin/create product", err);
    res.status(500).json({ error: "Failed to create product" });
  }
});

router.put("/products/:id", adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const payload = req.body;
    const updated = await Product.findByIdAndUpdate(id, payload, { new: true });
    if (!updated) return res.status(404).json({ error: "Product not found" });
    const io = req.app.get("io");
    if (io) (function(){ const io = (req && req.app && req.app.get('io')) || (typeof req !== 'undefined' && req && req.app && req.app.get('io')); const userId = req.user && (req.user.id || req.user._id) || (typeof updated !== 'undefined' && updated && updated.userId); if (io && userId) { io.to(`user_${userId}`).emit("product.updated", updated); } })();
    res.json({ ok: true, product: updated });
  } catch (err) {
    console.error("admin/update product", err);
    res.status(500).json({ error: "Failed to update product" });
  }
});

router.delete("/products/:id", adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await Product.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ error: "Product not found" });
    const io = req.app.get("io");
    if (io) (function(){ const io = (req && req.app && req.app.get('io')) || (typeof req !== 'undefined' && req && req.app && req.app.get('io')); const userId = req.user && (req.user.id || req.user._id) || (typeof { id } !== 'undefined' && { id } && { id }.userId); if (io && userId) { io.to(`user_${userId}`).emit("product.deleted", { id }); } })();
    res.json({ ok: true });
    try{ const io = req.app.get('io'); if(io) io.to('admins').emit('admin:update', { timestamp: Date.now() }); }catch(e){}
  } catch (err) {
    console.error("admin/delete product", err);
    res.status(500).json({ error: "Failed to delete product" });
  }
});

module.exports = router;

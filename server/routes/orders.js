// server/routes/orders.js
const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");

// optional auth middleware (best-effort)
const { requireAuth } = (() => {
  try {
    return require("../middleware/auth");
  } catch (e) {
    return { requireAuth: (req, res, next) => next() };
  }
})();

// Safe model loader
function safeRequireModel(name) {
  try {
    const p = path.join(__dirname, "..", "models", name);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) return require(p);
  } catch (e) {
    console.warn("safeRequireModel failed for", name, e && e.message);
  }
  return null;
}

const OrderModel = safeRequireModel("Order");

// Helper: get io safely
function getIo(req) {
  try {
    return req && req.app && typeof req.app.get === "function"
      ? req.app.get("io")
      : null;
  } catch (e) {
    return null;
  }
}

// Compute order totals (best-effort)
function computeTotalFromItems(items = []) {
  if (!Array.isArray(items)) return 0;
  return items.reduce((s, it) => {
    const price = Number(it.price || it.unitPrice || 0);
    const qty = Number(it.quantity || it.qty || it.count || 1);
    return s + price * qty;
  }, 0);
}

/**
 * POST /api/orders
 * Create a new order.
 * - If you have requireAuth middleware active, the endpoint will use req.user to set userId
 * - Emits realtime events:
 *   - "order:created" (global)
 *   - "order:new" (alternate)
 *   - "admin:order:changed" to admins room with { action: "added", order }
 *   - "order:created" to the user room `user_{userId}`
 * - Also emits "admin:update" with totalOrders (best-effort)
 */
router.post("/", requireAuth, async (req, res) => {
  try {
    if (!OrderModel) {
      console.warn("OrderModel not found");
      return res.status(500).json({ error: "Order model missing on server" });
    }

    const payload = req.body || {};

    // prefer server-side generated orderId if not provided
    const orderId = payload.orderId || `ORD-${Date.now()}`;

    // derive userId from authenticated user if present
    const userIdFromReq =
      (req.user && (req.user.id || req.user._id || req.user.userId)) || null;
    const userIdProvided = payload.userId || payload.customerId || null;
    const userId = userIdFromReq || userIdProvided || null;

    const items = Array.isArray(payload.items) ? payload.items : [];
    const computedTotal = computeTotalFromItems(items);
    const amount = Number(payload.amount ?? payload.total ?? computedTotal);

    const orderData = {
      orderId,
      customerName: payload.customerName || payload.name || "",
      customerEmail: payload.customerEmail || payload.email || "",
      items,
      amount,
      total: amount,
      paymentMethod: payload.paymentMethod || "unknown",
      status: payload.status || "placed",
      shipping: payload.shipping || {},
      createdAt: new Date(),
      userId: userId ? String(userId) : null,
    };

    // create and save
    const order = new OrderModel(orderData);
    await order.save();

    // emit realtime events (best-effort)
    try {
      const io = getIo(req);
      if (io) {
        // global public event
        io.emit("order:created", order);
        // alternate names some clients listen for
        io.emit("order:new", order);
        io.emit("order:added", order);

        // admin scoped
        io.to("admins").emit("admin:order:changed", {
          action: "added",
          order,
        });

        // notify owning user room if userId available (room name: user_{id})
        if (order.userId) {
          io.to(`user_${order.userId}`).emit("order:created", order);
          io.to(`user_${order.userId}`).emit("order:placed", order);
        }
      }
    } catch (e) {
      console.warn("Realtime emit (create) failed:", e && e.message);
    }

    // best-effort: emit admin stats update (totalOrders)
    (async () => {
      try {
        if (!OrderModel) return;
        const totalOrders = await OrderModel.countDocuments();
        const io = getIo(req);
        if (io) {
          io.to("admins").emit("admin:update", { totalOrders });
        }
      } catch (e) {
        // ignore
      }
    })();

    return res.status(201).json(order);
  } catch (err) {
    console.error("POST /api/orders error:", err && (err.message || err));
    return res.status(500).json({ error: "Server error" });
  }
});

/**
 * PUT /api/orders/:id
 * Update an order by id.
 * - Emits order:updated (global), admin:order:changed and user room update.
 */
router.put("/:id", requireAuth, async (req, res) => {
  try {
    if (!OrderModel) {
      console.warn("OrderModel not found");
      return res.status(500).json({ error: "Order model missing on server" });
    }
    const id = req.params.id;
    if (!id) return res.status(400).json({ error: "Missing order id" });

    const updatePayload = Object.assign({}, req.body || {});
    updatePayload.updatedAt = new Date();

    const updated = await OrderModel.findByIdAndUpdate(id, updatePayload, {
      new: true,
    }).lean();

    if (!updated) return res.status(404).json({ error: "Not found" });

    // emit updates
    try {
      const io = getIo(req);
      if (io) {
        io.emit("order:updated", updated);
        io.to("admins").emit("admin:order:changed", {
          action: "updated",
          order: updated,
        });
        if (updated.userId) {
          io.to(`user_${updated.userId}`).emit("order:updated", updated);
        }
      }
    } catch (e) {
      console.warn("Realtime emit (update) failed:", e && e.message);
    }

    return res.json(updated);
  } catch (err) {
    console.error("PUT /api/orders/:id error:", err && (err.message || err));
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

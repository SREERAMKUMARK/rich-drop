/**
 * Admin routes for orders (safe populate variant)
 *
 * Mount this file at: app.use('/api/admin', require('./routes/adminOrders'))
 *
 * Exposes:
 *  - GET  /orders                 -> list all orders (adminOnly)
 *  - GET  /orders/:id             -> get single order (adminOnly)
 *  - POST /orders/:id/status      -> update status (adminOnly)
 *  - POST /orders/:id/verify-payment -> mark payment verified & set status to 'paid' (adminOnly)
 *  - POST /orders/:id/accept-shipping-draft -> promote shippingDraft -> shipping (adminOnly)
 *
 * Emits realtime events (best-effort) using req.app.get('io'):
 *  - admin:order:changed { action, order }
 *  - order:updated (to user room) with the updated order
 *
 * Defensive: will not crash if models are not registered.
 */

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");

const mongoose = (() => {
  try {
    return require("mongoose");
  } catch (e) {
    return null;
  }
})();

// safe adminOnly middleware (fallback to allow-through - adjust to your needs)
const adminOnly = (() => {
  try {
    return require("../middleware/adminOnly");
  } catch (e) {
    return (req, res, next) => next();
  }
})();

// safe model loader (returns null if model missing)
function safeRequireModel(name) {
  try {
    const p = path.join(__dirname, "..", "models", name);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) {
      return require(p);
    }
  } catch (err) {
    console.warn("safeRequireModel failed for", name, err && err.message);
  }
  return null;
}

const Order = safeRequireModel("Order");

// helper to emit realtime events (tries utils/realtime then falls back to io)
function makeRealtime(req) {
  try {
    const rtUtil = require("../utils/realtime");
    if (typeof rtUtil === "function") return rtUtil(req.app);
  } catch (e) {
    // ignore - fallback below
  }
  const io = req && req.app ? req.app.get("io") : null;
  if (!io) return null;
  return {
    emitToAdmins: (ev, payload) => {
      try {
        io.to("admins").emit(ev, payload);
      } catch (e) {
        console.warn("emitToAdmins failed", e && e.message);
      }
    },
    emitToUser: (uid, ev, payload) => {
      try {
        io.to(`user_${uid}`).emit(ev, payload);
      } catch (e) {
        console.warn("emitToUser failed", e && e.message);
      }
    },
    emitGlobal: (ev, payload) => {
      try {
        io.emit(ev, payload);
      } catch (e) {
        console.warn("emitGlobal failed", e && e.message);
      }
    },
  };
}

/* ---------------------------
   Utility: build a safe filter for an order identifier
   Accepts a supplied id (which may be ObjectId or a custom orderId)
   Returns a Mongo filter object suitable for findOne / findOneAndUpdate
   --------------------------- */
function buildOrderIdFilter(id) {
  if (!id) return null;

  // If mongoose is present and id is a valid ObjectId, prefer _id
  if (mongoose && mongoose.Types && mongoose.Types.ObjectId.isValid(id)) {
    // still include fallback fields in $or so orderId-only records are found too
    return {
      $or: [
        { _id: id },
        { orderId: id },
        { id: id },
        { "meta.orderId": id },
        { "payment.orderId": id },
      ],
    };
  }

  // if not an ObjectId, search by orderId/id/metadata fields
  return {
    $or: [
      { orderId: id },
      { id: id },
      { "meta.orderId": id },
      { "payment.orderId": id },
    ],
  };
}

/* ---------------------------
   Helper: safely call populate only if the target model is registered
   Accepts a query object and a list of populate paths (strings).
   This prevents MissingSchemaError when the model referenced in populate
   hasn't been registered with mongoose yet.
   --------------------------- */
function safePopulate(query, pathStr) {
  if (!query || !pathStr) return;
  try {
    // Extract model name heuristically: common paths like 'user' -> 'User',
    // 'items.product' -> 'Product', 'items.product.vendor' -> 'Vendor', etc.
    const pathParts = String(pathStr).split(".");
    const last = pathParts[pathParts.length - 1];
    if (!last) return;

    // Model name candidates we might try
    const tryNames = [
      // common exact path -> model map
      last,
      last.charAt(0).toUpperCase() + last.slice(1),
      last.charAt(0).toUpperCase() + last.slice(1).replace(/s$/, ""),
    ].filter(Boolean);

    // If mongoose is available, check mongoose.modelNames()
    if (mongoose && typeof mongoose.modelNames === "function") {
      const names = mongoose.modelNames();
      // Try to find a matching model name (case-insensitive)
      const found = tryNames.find((n) =>
        names.some((m) => m.toLowerCase() === String(n).toLowerCase())
      );
      if (found) {
        try {
          // perform populate only when safe
          query.populate && query.populate(pathStr);
        } catch (e) {
          console.warn(
            "safePopulate populate failed for",
            pathStr,
            e && e.message
          );
        }
      } else {
        // no model found; skip populate
      }
      return;
    }

    // If mongoose not present, attempt to populate but guard with try/catch
    try {
      query.populate && query.populate(pathStr);
    } catch (e) {
      console.warn(
        "safePopulate populate fallback failed",
        pathStr,
        e && e.message
      );
    }
  } catch (err) {
    // swallow any unexpected error
    console.warn("safePopulate unexpected error:", err && err.message);
  }
}

/* ---------------------------
   Admin: list all orders
   GET /orders
   --------------------------- */
router.get("/orders", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });

    const q = Order.find({}).sort({ createdAt: -1 });

    // safe populate checks
    safePopulate(q, "user");
    safePopulate(q, "items.product");

    // ensure we call lean/exec correctly
    const orders = q.lean ? await q.lean().exec() : await q.exec();
    return res.json(orders);
  } catch (err) {
    console.error("Admin orders list error", err);
    return res.status(500).json({ error: "Failed to list admin orders" });
  }
});

/* ---------------------------
   Admin: get single order
   GET /orders/:id
   Robust: accepts either _id (ObjectId) or orderId/id/meta fields
   --------------------------- */
router.get("/orders/:id", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Order id required" });

    const filter = buildOrderIdFilter(id);
    if (!filter) return res.status(400).json({ error: "Invalid order id" });

    let q = Order.findOne(filter);

    // safe populate candidate paths
    safePopulate(q, "user");
    safePopulate(q, "items.product");

    const order = q.lean ? await q.lean().exec() : await q.exec();
    if (!order) return res.status(404).json({ error: "Order not found" });

    return res.json({ order });
  } catch (err) {
    console.error("admin get order err", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/* ---------------------------
   Admin: update order status
   POST /orders/:id/status
   body: { status: "...", courier?, tracking? }
   --------------------------- */
router.post("/orders/:id/status", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Order id required" });

    const { status, courier, tracking } = req.body;
    if (
      typeof status === "undefined" &&
      typeof courier === "undefined" &&
      typeof tracking === "undefined"
    ) {
      return res.status(400).json({ error: "No update fields provided" });
    }

    const update = {};
    if (typeof status !== "undefined") update.status = status;
    if (typeof courier !== "undefined") update.courier = courier;
    if (typeof tracking !== "undefined") update.tracking = tracking;
    update.updatedAt = new Date();

    const filter = buildOrderIdFilter(id);
    if (!filter) return res.status(400).json({ error: "Invalid order id" });

    const updated = await Order.findOneAndUpdate(
      filter,
      { $set: update },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ error: "Order not found" });

    const realtime = makeRealtime(req);
    try {
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:order:changed", {
          action: "updated",
          order: updated,
        });
      } else if (req.app && req.app.get("io")) {
        req.app
          .get("io")
          .to("admins")
          .emit("admin:order:changed", { action: "updated", order: updated });
      }

      const uid =
        (updated.user && (updated.user._id || updated.user.id)) ||
        updated.user ||
        updated.userId ||
        null;
      if (uid) {
        if (realtime && typeof realtime.emitToUser === "function") {
          realtime.emitToUser(String(uid), "order:updated", updated);
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .to(`user_${String(uid)}`)
            .emit("order:updated", updated);
        }
      }
    } catch (e) {
      console.warn("Failed to emit admin order updated", e && e.message);
    }

    return res.json(updated);
  } catch (err) {
    console.error("admin update order status error", err);
    return res.status(500).json({ error: "Failed to update order status" });
  }
});

/* ---------------------------
   Admin: verify payment + mark paid
   POST /orders/:id/verify-payment
   --------------------------- */
router.post("/orders/:id/verify-payment", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: "Order id required" });

    const filter = buildOrderIdFilter(id);
    if (!filter) return res.status(400).json({ error: "Invalid order id" });

    const orderDoc = await Order.findOne(filter);
    if (!orderDoc) return res.status(404).json({ error: "Order not found" });

    // set payment flags - adapt field names to your Order schema
    orderDoc.paymentVerified = true;
    orderDoc.status = req.body.status || "paid";
    orderDoc.updatedAt = new Date();
    await orderDoc.save();

    // Lean copy for response and events
    const updated = (await Order.findOne(filter).lean()) || null;

    const realtime = makeRealtime(req);
    try {
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:order:changed", {
          action: "updated",
          order: updated,
        });
      } else if (req.app && req.app.get("io")) {
        req.app
          .get("io")
          .to("admins")
          .emit("admin:order:changed", { action: "updated", order: updated });
      }

      const uid =
        (updated.user && updated.user._id) ||
        updated.user ||
        updated.userId ||
        null;
      if (uid) {
        if (realtime && typeof realtime.emitToUser === "function") {
          realtime.emitToUser(String(uid), "order:updated", updated);
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .to(`user_${String(uid)}`)
            .emit("order:updated", updated);
        }
      }
    } catch (e) {
      console.warn("Failed to emit order verification events", e && e.message);
    }

    return res.json({ ok: true, order: updated });
  } catch (err) {
    console.error("verify-payment err", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

/* ---------------------------
   Admin: accept shipping draft -> promote to shipping
   POST /orders/:id/accept-shipping-draft
   Body: optional { mergeExisting: boolean } (default true)
   --------------------------- */
router.post(
  "/orders/:id/accept-shipping-draft",
  adminOnly,
  async (req, res) => {
    try {
      if (!Order) return res.status(500).json({ error: "Order model missing" });
      const { id } = req.params;
      if (!id) return res.status(400).json({ error: "Order id required" });

      const filter = buildOrderIdFilter(id);
      if (!filter) return res.status(400).json({ error: "Invalid order id" });

      const orderDoc = await Order.findOne(filter);
      if (!orderDoc) return res.status(404).json({ error: "Order not found" });

      if (!orderDoc.shippingDraft) {
        return res.status(400).json({ error: "No shipping draft present" });
      }

      const mergeExisting = req.body.mergeExisting !== false;

      // Promote draft to canonical shipping
      if (mergeExisting) {
        orderDoc.shipping = {
          ...(orderDoc.shipping || {}),
          ...(orderDoc.shippingDraft || {}),
        };
      } else {
        orderDoc.shipping = { ...(orderDoc.shippingDraft || {}) };
      }

      // clear draft and update timestamps
      orderDoc.shippingDraft = null;
      orderDoc.updatedAt = new Date();
      await orderDoc.save();

      const updated = (await Order.findOne(filter).lean()) || null;

      // Emit events to admins and user
      const realtime = makeRealtime(req);
      try {
        if (realtime && typeof realtime.emitToAdmins === "function") {
          realtime.emitToAdmins("admin:order:changed", {
            action: "updated",
            order: updated,
          });
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .to("admins")
            .emit("admin:order:changed", { action: "updated", order: updated });
        }

        const uid =
          (updated.user && (updated.user._id || updated.user.id)) ||
          updated.user ||
          updated.userId ||
          null;
        if (uid) {
          if (realtime && typeof realtime.emitToUser === "function") {
            realtime.emitToUser(String(uid), "order:updated", updated);
          } else if (req.app && req.app.get("io")) {
            req.app
              .get("io")
              .to(`user_${String(uid)}`)
              .emit("order:updated", updated);
          }
        }
      } catch (e) {
        console.warn(
          "Failed to emit accept-shipping-draft events",
          e && e.message
        );
      }

      return res.json({ ok: true, order: updated });
    } catch (err) {
      console.error("accept-shipping-draft err", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  }
);

module.exports = router;

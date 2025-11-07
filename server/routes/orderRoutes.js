// server/routes/orderRoutes.js
const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

// --- safe middleware imports (fallback to no-op if missing) ---
const { requireAuth } = (() => {
  try {
    return require("../middleware/auth");
  } catch (e) {
    return { requireAuth: (req, res, next) => next() };
  }
})();
const adminOnly = (() => {
  try {
    return require("../middleware/adminOnly");
  } catch (e) {
    return (req, res, next) => next();
  }
})();

// --- safe model loader ---
function safeRequire(name) {
  try {
    const p = path.join(__dirname, "..", "models", name);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) return require(p);
  } catch (e) {
    console.warn("safeRequire failed for", name, e && e.message);
  }
  return null;
}
const Order = safeRequire("Order");

// --- realtime helper (tries utils/realtime then req.app.get('io')) ---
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

/* -------------------------------------------------------------------------- */
/*                                 USER ROUTES                                */
/* -------------------------------------------------------------------------- */

/**
 * POST /api/orders
 * - Create a new order (authenticated users)
 * - Emits: order:created (global), admin:order:changed { action: 'added', order }, per-user event
 * - Also emits admin:update { totalOrders } (best-effort)
 */
router.post("/", requireAuth, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });

    const { items = [], userEmail, meta = {} } = req.body;
    const uid =
      (req.user && (req.user.id || req.user._id || req.user.userId)) ||
      req.body.userId ||
      null;
    if (!uid) return res.status(401).json({ error: "Authentication required" });

    // Safely build ObjectId (use `new`)
    let uObj = null;
    try {
      if (mongoose.Types.ObjectId.isValid(String(uid))) {
        uObj = new mongoose.Types.ObjectId(String(uid));
      }
    } catch (e) {
      uObj = null;
    }

    const order = new Order({
      user: uObj,
      userEmail: userEmail || (req.user && (req.user.email || "")) || "",
      items,
      meta,
      status: "created",
      createdAt: new Date(),
    });

    // compute total (best-effort)
    try {
      if (typeof order.computeTotal === "function") order.computeTotal();
      else
        order.total =
          (Array.isArray(items) &&
            items.reduce(
              (s, it) =>
                s +
                (Number(it.price || it.unitPrice) || 0) *
                  (Number(it.qty || it.quantity) || 1),
              0
            )) ||
          Number(order.total) ||
          0;
    } catch (e) {
      order.total =
        (Array.isArray(items) &&
          items.reduce(
            (s, it) =>
              s +
              (Number(it.price || it.unitPrice) || 0) *
                (Number(it.qty || it.quantity) || 1),
            0
          )) ||
        Number(req.body.total || 0) ||
        0;
    }

    await order.save();

    // Emit realtime events
    try {
      const realtime = makeRealtime(req);
      // global public event
      if (realtime && typeof realtime.emitGlobal === "function") {
        realtime.emitGlobal("order:created", order);
        realtime.emitGlobal("order:new", order);
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").emit("order:created", order);
        req.app.get("io").emit("order:new", order);
      }

      // admin-scoped event
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:order:changed", {
          action: "added",
          order,
        });
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").to("admins").emit("admin:order:changed", {
          action: "added",
          order,
        });
      }

      // notify the owning user room
      const userRoomId = order.user
        ? String(order.user)
        : uObj
        ? String(uObj)
        : null;
      if (userRoomId) {
        if (realtime && typeof realtime.emitToUser === "function") {
          realtime.emitToUser(userRoomId, "order:created", order);
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .to(`user_${userRoomId}`)
            .emit("order:created", order);
        }
      }
    } catch (e) {
      console.warn("Failed to emit realtime order events", e && e.message);
    }

    // best-effort admin stats update
    (async () => {
      try {
        const totalOrders = await Order.countDocuments();
        const rt = makeRealtime(req);
        if (rt && typeof rt.emitToAdmins === "function") {
          rt.emitToAdmins("admin:update", { totalOrders });
        } else if (req.app && req.app.get("io")) {
          req.app.get("io").to("admins").emit("admin:update", { totalOrders });
        }
      } catch (e) {
        // ignore
      }
    })();

    return res.status(201).json(order);
  } catch (err) {
    console.error("Create order error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to create order" });
  }
});

/**
 * GET /api/orders
 * - List authenticated user's orders
 * - Admins can optionally pass ?userId to list for a user
 */
router.get("/", requireAuth, async (req, res) => {
  try {
    if (!Order) return res.json([]);
    let q = { user: req.user && req.user._id };

    if (
      req.user &&
      req.user.role === "admin" &&
      req.query &&
      req.query.userId
    ) {
      const candidate = req.query.userId;
      if (mongoose.Types.ObjectId.isValid(candidate)) q = { user: candidate };
      else return res.status(400).json({ error: "Invalid userId query param" });
    }

    const orders = await Order.find(q)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json(orders);
  } catch (err) {
    console.error("List orders error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to list orders" });
  }
});

/**
 * GET /api/orders/:id
 * - Single order; owner or admin only
 */
router.get("/:id", requireAuth, async (req, res) => {
  try {
    if (!Order) return res.status(404).json({ error: "Order model missing" });
    const { id } = req.params;
    const order = await Order.findById(id).lean();
    if (!order) return res.status(404).json({ error: "Order not found" });

    if (
      String(order.user) !== String(req.user._id) &&
      req.user.role !== "admin"
    )
      return res.status(403).json({ error: "Not authorized" });

    return res.json(order);
  } catch (err) {
    console.error("Get order error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to get order" });
  }
});

/* -------------------------------------------------------------------------- */
/*                                ADMIN ROUTES                                */
/* -------------------------------------------------------------------------- */

/**
 * GET /api/admin/all
 * - Older admin endpoint kept intact
 */
router.get("/admin/all", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const orders = await Order.find({}).sort({ createdAt: -1 }).lean();
    return res.json(orders);
  } catch (err) {
    console.error("Admin list orders error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to list orders" });
  }
});

/**
 * GET /api/admin/orders
 * - Compatibility endpoint used by client (AdminOrders.jsx)
 */
router.get("/admin/orders", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const orders = await Order.find({}).sort({ createdAt: -1 }).lean();
    return res.json(orders);
  } catch (err) {
    console.error("Admin orders list error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to list admin orders" });
  }
});

/**
 * POST /api/admin/orders/:id/status
 * - Admin can update order status. Emits updates to admins and user room.
 */
router.post("/admin/orders/:id/status", adminOnly, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });
    const { id } = req.params;
    const { status } = req.body;
    if (typeof status === "undefined")
      return res.status(400).json({ error: "Missing status" });

    const updated = await Order.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ error: "Order not found" });

    const realtime = makeRealtime(req);
    try {
      if (realtime && typeof realtime.emitToAdmins === "function")
        realtime.emitToAdmins("admin:order:changed", {
          action: "updated",
          order: updated,
        });
      else if (req.app && req.app.get("io"))
        req.app
          .get("io")
          .to("admins")
          .emit("admin:order:changed", { action: "updated", order: updated });

      if (updated.user) {
        if (realtime && typeof realtime.emitToUser === "function")
          realtime.emitToUser(String(updated.user), "order:updated", updated);
        else if (req.app && req.app.get("io"))
          req.app
            .get("io")
            .to(`user_${String(updated.user)}`)
            .emit("order:updated", updated);
      }
    } catch (e) {
      console.warn("Failed to emit admin order updated", e && e.message);
    }

    return res.json(updated);
  } catch (err) {
    console.error(
      "Admin update order status error",
      err && (err.message || err)
    );
    return res.status(500).json({ error: "Failed to update order status" });
  }
});

/* -------------------------------------------------------------------------- */
/*                              ORDER UPDATES (PUT)                            */
/* -------------------------------------------------------------------------- */

/**
 * PUT /api/orders/:id
 * - Update order (owner or admin)
 * - Emits order:updated (global), admin:order:changed and user-room update
 */
router.put("/:id", requireAuth, async (req, res) => {
  try {
    if (!Order) return res.status(500).json({ error: "Order model missing" });

    const { id } = req.params;
    const { status, courier, tracking, items, total } = req.body;

    const existing = await Order.findById(id).lean();
    if (!existing) return res.status(404).json({ error: "Order not found" });

    if (
      String(existing.user) !== String(req.user._id) &&
      req.user.role !== "admin"
    )
      return res
        .status(403)
        .json({ error: "Not authorized to update this order" });

    const update = {};
    if (typeof status !== "undefined") update.status = status;
    if (typeof courier !== "undefined") update.courier = courier;
    if (typeof tracking !== "undefined") update.tracking = tracking;
    if (Array.isArray(items)) update.items = items;
    if (typeof total !== "undefined") update.total = total;
    update.updatedAt = new Date();

    const updated = await Order.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ error: "Order not found" });

    const realtime = makeRealtime(req);
    try {
      // global/public update
      if (realtime && typeof realtime.emitGlobal === "function")
        realtime.emitGlobal("order:updated", updated);
      else if (req.app && req.app.get("io"))
        req.app.get("io").emit("order:updated", updated);

      // admin scoped
      if (realtime && typeof realtime.emitToAdmins === "function")
        realtime.emitToAdmins("admin:order:changed", {
          action: "updated",
          order: updated,
        });
      else if (req.app && req.app.get("io"))
        req.app
          .get("io")
          .to("admins")
          .emit("admin:order:changed", { action: "updated", order: updated });

      // user room
      if (updated.user) {
        if (realtime && typeof realtime.emitToUser === "function")
          realtime.emitToUser(String(updated.user), "order:updated", updated);
        else if (req.app && req.app.get("io"))
          req.app
            .get("io")
            .to(`user_${String(updated.user)}`)
            .emit("order:updated", updated);
      }
    } catch (e) {
      console.warn("Failed to emit order:updated", e && e.message);
    }

    return res.json(updated);
  } catch (err) {
    console.error("Update order error", err && (err.message || err));
    return res.status(500).json({ error: "Failed to update order" });
  }
});

module.exports = router;

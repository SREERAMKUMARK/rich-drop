// server/routes/admin/index.js
// Defensive admin router: resilient to missing models, emits socket events when available.
// Replaces the existing file — keep this path and restart your server after saving.

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";

// --- Helpers --------------------------------------------------------------

// Safe require from server/models; returns null instead of throwing.
function safeRequire(modelName) {
  try {
    // support both "models/Model" and "models/Model.js"
    const full = path.join(__dirname, "..", "..", "models", modelName);
    if (fs.existsSync(full + ".js") || fs.existsSync(full)) {
      const required = require(full);
      console.log(`safeRequire: loaded models/${modelName}`);
      return required;
    } else {
      console.log(`safeRequire: models/${modelName} not found`);
    }
  } catch (err) {
    console.warn(
      `safeRequire: failed to require models/${modelName}:`,
      err.message || err
    );
  }
  return null;
}

// Read token from cookie or Authorization header
function extractToken(req) {
  const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
  const authHeader = req.header("Authorization");
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  return cookieToken || headerToken || null;
}

// Simple requireAdmin middleware (non-throwing)
async function requireAdmin(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });
    const payload = jwt.verify(token, JWT_SECRET);
    const isAdmin =
      payload?.role === "admin" ||
      (payload?.email && payload.email.toLowerCase().endsWith("@admin.com"));
    if (!isAdmin) return res.status(403).json({ error: "Admin required" });
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Get socket.io instance (if present) wrapped with helper emitters
function getRealtimeHelpers(app) {
  const io = app && app.get ? app.get("io") : null;
  return {
    emitToAdmins: (event, payload) => {
      try {
        if (io) io.to("admins").emit(event, payload);
      } catch (e) {
        console.warn("emitToAdmins failed:", e.message || e);
      }
    },
    emitToUser: (userId, event, payload) => {
      try {
        if (io && userId) io.to(`user_${userId}`).emit(event, payload);
      } catch (e) {
        console.warn("emitToUser failed:", e.message || e);
      }
    },
    emitGlobal: (event, payload) => {
      try {
        if (io) io.emit(event, payload);
      } catch (e) {
        console.warn("emitGlobal failed:", e.message || e);
      }
    },
    io,
  };
}

// --- Load models safely --------------------------------------------------
const Product = safeRequire("Product");
const Customer = safeRequire("Customer");
const Order = safeRequire("Order");
const Payment = safeRequire("Payment");

// --- Multer setup for product images -------------------------------------
const uploadDir = path.join(__dirname, "..", "..", "uploads", "products");
try {
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
} catch (err) {
  console.warn("Could not ensure uploadDir:", err.message || err);
}
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || "";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files allowed"), false);
    }
    cb(null, true);
  },
});

// ---------------- ROUTES ----------------

// GET /api/admin/products
// If Product model missing -> return [] (helps client render in dev)
router.get("/products", async (req, res) => {
  try {
    if (!Product) return res.json([]);
    // If Product exists, try to ensure requester is admin
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const ok =
        payload?.role === "admin" ||
        (payload?.email && payload.email.toLowerCase().endsWith("@admin.com"));
      if (!ok) return res.status(403).json({ error: "Admin required" });
    } catch (err) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
    const products = await Product.find().sort({ createdAt: -1 }).lean();
    return res.json(products);
  } catch (err) {
    console.error("admin/products GET error:", err.message || err);
    return res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/products
router.post(
  "/products",
  requireAdmin,
  upload.array("images", 6),
  async (req, res) => {
    try {
      if (!Product)
        return res.status(500).json({ error: "Product model missing" });

      const { name, description, price, stock, category } = req.body;
      if (!name || typeof price === "undefined")
        return res.status(400).json({ error: "Name & price required" });

      const images = (req.files || []).map(
        (f) => `/uploads/products/${path.basename(f.path)}`
      );

      const p = new Product({
        name: name.trim(),
        description: description || "",
        price: Number(price) || 0,
        stock: Number(stock) || 0,
        category: category || "general",
        images,
      });

      await p.save();

      // emit socket events
      const realtime = getRealtimeHelpers(req.app);
      realtime.emitToAdmins("admin:product:changed", {
        action: "added",
        product: p,
      });
      realtime.emitGlobal("admin:update", {
        totalProducts: (await Product.countDocuments()) || 0,
      });

      return res.status(201).json(p);
    } catch (err) {
      console.error("admin/products POST error:", err.message || err);
      return res.status(500).json({ error: "Server error" });
    }
  }
);

// PUT /api/admin/products/:id
router.put(
  "/products/:id",
  requireAdmin,
  upload.array("images", 6),
  async (req, res) => {
    try {
      if (!Product)
        return res.status(500).json({ error: "Product model missing" });

      const { id } = req.params;
      const { name, description, price, stock, category, removeImages } =
        req.body;
      const update = {};

      if (typeof name === "string") update.name = name.trim();
      if (typeof description === "string") update.description = description;
      if (typeof price !== "undefined") update.price = Number(price) || 0;
      if (typeof stock !== "undefined") update.stock = Number(stock) || 0;
      if (typeof category === "string") update.category = category;

      const newImgs = (req.files || []).map(
        (f) => `/uploads/products/${path.basename(f.path)}`
      );
      if (newImgs.length) {
        const existing = (await Product.findById(id).lean())?.images || [];
        update.images = [...existing, ...newImgs];
      }

      if (removeImages) {
        const toRemove = Array.isArray(removeImages)
          ? removeImages
          : String(removeImages).split(",");
        const current = (await Product.findById(id).lean())?.images || [];
        update.images = (update.images || current).filter(
          (img) => !toRemove.includes(img)
        );
      }

      const updated = await Product.findByIdAndUpdate(
        id,
        { $set: update },
        { new: true }
      ).lean();
      if (!updated) return res.status(404).json({ error: "Product not found" });

      const realtime = getRealtimeHelpers(req.app);
      realtime.emitToAdmins("admin:product:changed", {
        action: "updated",
        product: updated,
      });
      realtime.emitGlobal("admin:update", {
        totalProducts: (await Product.countDocuments()) || 0,
      });

      return res.json(updated);
    } catch (err) {
      console.error("admin/products PUT error:", err.message || err);
      return res.status(500).json({ error: "Server error" });
    }
  }
);

// DELETE /api/admin/products/:id
router.delete("/products/:id", requireAdmin, async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });

    const { id } = req.params;
    const removed = await Product.findByIdAndDelete(id).lean();
    if (!removed) return res.status(404).json({ error: "Product not found" });

    // delete image files if exist
    try {
      (removed.images || []).forEach((imgPath) => {
        if (!imgPath) return;
        const p = path.join(__dirname, "..", "..", imgPath.replace(/^\//, ""));
        if (fs.existsSync(p)) fs.unlinkSync(p);
      });
    } catch (e) {
      console.warn("Failed to remove product image files:", e.message || e);
    }

    const realtime = getRealtimeHelpers(req.app);
    realtime.emitToAdmins("admin:product:changed", {
      action: "removed",
      product: removed,
    });
    realtime.emitGlobal("admin:update", {
      totalProducts: (await Product.countDocuments()) || 0,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error("admin/products DELETE error:", err.message || err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/stats
router.get("/stats", async (req, res) => {
  try {
    const totalUsers = Customer ? await Customer.countDocuments() : 0;

    let totalOrders = 0;
    let revenue = 0;
    if (Order) {
      totalOrders = await Order.countDocuments();
      try {
        const agg = await Order.aggregate([
          { $group: { _id: null, revenue: { $sum: "$total" } } },
        ]);
        revenue = agg.length > 0 ? agg[0].revenue : 0;
      } catch (e) {
        revenue = 0;
      }
    }

    let pendingPayments = 0;
    if (Payment) {
      try {
        pendingPayments = await Payment.countDocuments({ status: "pending" });
      } catch (e) {
        pendingPayments = 0;
      }
    }

    return res.json({ totalUsers, totalOrders, revenue, pendingPayments });
  } catch (err) {
    console.error("admin/stats error:", err.message || err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/users (protected)
router.get("/users", requireAdmin, async (req, res) => {
  try {
    if (!Customer)
      return res.status(404).json({ error: "Customer model missing" });
    const users = await Customer.find()
      .select("name email role createdAt phone")
      .sort({ createdAt: -1 })
      .lean();
    return res.json(users);
  } catch (err) {
    console.error("admin/users error:", err.message || err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/admin/orders (protected)
router.get("/orders", requireAdmin, async (req, res) => {
  try {
    if (!Order) return res.status(404).json({ error: "Order model missing" });
    const orders = await Order.find()
      .select("user items total status createdAt")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return res.json(orders);
  } catch (err) {
    console.error("admin/orders error:", err.message || err);
    return res.status(500).json({ error: "Server error" });
  }
});

// Simple debug endpoint to confirm router/mount & models
router.get("/__debug", (req, res) => {
  try {
    return res.json({
      ok: true,
      mountedAt: "/api/admin",
      env: process.env.NODE_ENV || "development",
      models: {
        Product: !!Product,
        Customer: !!Customer,
        Order: !!Order,
        Payment: !!Payment,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: "debug error" });
  }
});

module.exports = router;

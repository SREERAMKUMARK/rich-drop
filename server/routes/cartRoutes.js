// server/routes/cartRoutes.js
const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

// Safe require helpers (won't crash server if optional models missing)
function safeRequire(modelName) {
  try {
    const p = path.join(__dirname, "..", "models", modelName);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) return require(p);
  } catch (err) {
    console.warn("safeRequire failed for", modelName, err && err.message);
  }
  return null;
}

const Cart = safeRequire("Cart");
const Product = safeRequire("Product");
const { requireAuth } = (() => {
  try {
    return require("../middleware/auth");
  } catch (e) {
    return { requireAuth: (req, res, next) => next() }; // no-op if missing
  }
})();

// Utility: get io or realtime helper
function getRealtime(req) {
  try {
    // prefer utils/realtime if exists (keeps your existing abstraction)
    const realtime = require("../utils/realtime")(req.app);
    if (realtime) return realtime;
  } catch (e) {
    // ignore
  }
  // fallback to raw io instance
  const io = req && req.app ? req.app.get("io") : null;
  if (io) {
    return {
      emitToUser: (uid, ev, payload) => {
        try {
          io.to(`user_${uid}`).emit(ev, payload);
        } catch (e) {
          console.warn("emitToUser failed", e && e.message);
        }
      },
      emitToAdmins: (ev, payload) => {
        try {
          io.to("admins").emit(ev, payload);
        } catch (e) {
          console.warn("emitToAdmins failed", e && e.message);
        }
      },
    };
  }
  return null;
}

function toObjectId(id) {
  try {
    return mongoose.Types.ObjectId(String(id));
  } catch {
    return null;
  }
}

async function getOrCreateCart(userId) {
  if (!Cart) throw new Error("Cart model missing");
  let cart = await Cart.findOne({ userId });
  if (!cart) {
    cart = new Cart({ userId, items: [] });
    await cart.save();
  }
  return cart;
}

// GET /api/cart  - returns current user's cart
router.get("/", requireAuth, async (req, res) => {
  try {
    if (!Cart) return res.status(500).json({ error: "Cart model missing" });

    const userId = req.user && (req.user._id || req.user.id);
    if (!userId)
      return res.status(401).json({ error: "Authentication required" });

    const cart = await Cart.findOne({ userId }).populate("items.productId");
    return res.json(cart || { items: [] });
  } catch (err) {
    console.error("GET /api/cart error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/cart/add
router.post("/add", requireAuth, async (req, res) => {
  try {
    if (!Cart) return res.status(500).json({ error: "Cart model missing" });

    const userId = req.user && (req.user._id || req.user.id);
    if (!userId)
      return res.status(401).json({ error: "Authentication required" });

    const { productId, qty } = req.body;
    if (!productId)
      return res.status(400).json({ error: "productId required" });

    const productObjId = toObjectId(productId);
    if (!productObjId)
      return res.status(400).json({ error: "Invalid productId" });

    const product = Product
      ? await Product.findById(productObjId).select("price name").lean().exec()
      : null;

    const cart = await getOrCreateCart(userId);
    const quantity = Math.max(1, parseInt(qty || 1, 10));
    const idx = cart.items.findIndex(
      (it) => String(it.productId) === String(productObjId)
    );

    if (idx >= 0) {
      // some carts use "quantity" or "qty" — support both defensively
      cart.items[idx].quantity =
        (cart.items[idx].quantity || cart.items[idx].qty || 0) + quantity;
    } else {
      cart.items.push({ productId: productObjId, quantity });
    }

    await cart.save();
    const populated = await Cart.findById(cart._id).populate("items.productId");

    // realtime notify this user only
    const realtime = getRealtime(req);
    try {
      if (realtime && typeof realtime.emitToUser === "function") {
        realtime.emitToUser(String(userId), "cart:updated", {
          cart: populated,
        });
      } else if (req.app && req.app.get("io")) {
        req.app
          .get("io")
          .to(`user_${String(userId)}`)
          .emit("cart:updated", { cart: populated });
      }
    } catch (e) {
      console.warn("Failed to emit cart:updated", e && e.message);
    }

    return res.json(populated);
  } catch (err) {
    console.error("POST /api/cart/add error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/cart/remove
router.post("/remove", requireAuth, async (req, res) => {
  try {
    if (!Cart) return res.status(500).json({ error: "Cart model missing" });

    const userId = req.user && (req.user._id || req.user.id);
    if (!userId)
      return res.status(401).json({ error: "Authentication required" });

    const { productId } = req.body;
    if (!productId)
      return res.status(400).json({ error: "productId required" });

    const productObjId = toObjectId(productId);
    if (!productObjId)
      return res.status(400).json({ error: "Invalid productId" });

    const cart = await Cart.findOne({ userId });
    if (!cart) return res.status(404).json({ error: "Cart not found" });

    cart.items = cart.items.filter(
      (it) => String(it.productId) !== String(productObjId)
    );
    await cart.save();
    const populated = await Cart.findById(cart._id).populate("items.productId");

    // realtime notify this user
    const realtime = getRealtime(req);
    try {
      if (realtime && typeof realtime.emitToUser === "function") {
        realtime.emitToUser(String(userId), "cart:updated", {
          cart: populated,
        });
      } else if (req.app && req.app.get("io")) {
        req.app
          .get("io")
          .to(`user_${String(userId)}`)
          .emit("cart:updated", { cart: populated });
      }
    } catch (e) {
      console.warn("Failed to emit cart:updated", e && e.message);
    }

    return res.json(populated);
  } catch (err) {
    console.error("POST /api/cart/remove error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;

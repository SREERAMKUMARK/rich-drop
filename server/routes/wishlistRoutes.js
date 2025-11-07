// server/routes/wishlistRoutes.js
const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const { Types } = require("mongoose");
const { requireAuth } = (() => {
  try {
    return require("../middleware/auth");
  } catch (e) {
    return { requireAuth: (req, res, next) => next() };
  }
})();

// safe require
function safeRequire(modelName) {
  try {
    const p = path.join(__dirname, "..", "models", modelName);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) return require(p);
  } catch (err) {
    console.warn("safeRequire failed for", modelName, err && err.message);
  }
  return null;
}
const Wishlist = safeRequire("Wishlist");

// helper: realtime abstraction
function getRealtime(req) {
  try {
    const realtime = require("../utils/realtime")(req.app);
    if (realtime) return realtime;
  } catch (e) {}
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
    };
  }
  return null;
}

// GET /api/wishlist
router.get("/", requireAuth, async (req, res) => {
  try {
    if (!Wishlist)
      return res
        .status(500)
        .json({ error: "Wishlist model not found (placeholder)" });

    const userId = req.user && (req.user._id || req.user.id);
    if (!userId)
      return res.status(401).json({ error: "Authentication required" });

    const list = await Wishlist.findOne({ user: userId }).populate(
      "items.product"
    );
    return res.json(list || { items: [] });
  } catch (err) {
    console.error("GET /api/wishlist", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/wishlist/toggle
router.post("/toggle", requireAuth, async (req, res) => {
  try {
    if (!Wishlist)
      return res
        .status(500)
        .json({ error: "Wishlist model not found (placeholder)" });

    const userId = req.user && (req.user._id || req.user.id);
    const { productId } = req.body;
    if (!userId || !productId)
      return res.status(400).json({ error: "userId and productId required" });

    // ensure productId is valid ObjectId-ish
    if (!Types.ObjectId.isValid(String(productId)))
      return res.status(400).json({ error: "Invalid productId" });

    let list = await Wishlist.findOne({ user: userId });
    if (!list) {
      list = new Wishlist({ user: userId, items: [] });
    }

    const idx = list.items.findIndex(
      (it) => String(it.product) === String(productId)
    );
    let added = false;
    if (idx >= 0) {
      list.items.splice(idx, 1);
    } else {
      list.items.push({ product: productId });
      added = true;
    }

    await list.save();
    const populated = await Wishlist.findById(list._id).populate(
      "items.product"
    );

    // emit to user their updated wishlist
    const realtime = getRealtime(req);
    try {
      if (realtime && typeof realtime.emitToUser === "function") {
        realtime.emitToUser(String(userId), "wishlist:updated", {
          wishlist: populated,
        });
      } else if (req.app && req.app.get("io")) {
        req.app
          .get("io")
          .to(`user_${String(userId)}`)
          .emit("wishlist:updated", { wishlist: populated });
      }
    } catch (e) {
      console.warn("Failed to emit wishlist:updated", e && e.message);
    }

    return res.json({ ok: true, wishlist: populated, added });
  } catch (err) {
    console.error("POST /api/wishlist/toggle", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;

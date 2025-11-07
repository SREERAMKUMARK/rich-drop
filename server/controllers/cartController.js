// server/controllers/cartController.js
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const mongoose = require("mongoose");

// Helper to safely convert to ObjectId
function toObjectId(id) {
  try {
    return mongoose.Types.ObjectId(String(id));
  } catch {
    return null;
  }
}

// Get or create cart (not used by atomic addItem but useful elsewhere)
async function getOrCreateCart(userId) {
  let cart = await Cart.findOne({ userId });
  if (!cart) cart = new Cart({ userId, items: [] });
  return cart;
}

// ---------- Handlers ----------

exports.getCart = async (req, res) => {
  try {
    if (!req.user)
      return res.status(401).json({ error: "Authentication required" });

    const userId = toObjectId(req.user._id);
    const cart = await Cart.findOne({ userId }).populate("items.productId");
    return res.json(cart || { items: [] });
  } catch (err) {
    console.error("getCart error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

/*
  Atomic addItem:
  1) Try to increment an existing item's quantity using findOneAndUpdate with positional operator.
  2) If not present, push a new item and upsert the cart.
  This reduces race conditions and duplicate-cart issues.
*/
exports.addItem = async (req, res) => {
  try {
    if (!req.user)
      return res.status(401).json({ error: "Authentication required" });

    const { productId, qty } = req.body;
    if (!productId)
      return res.status(400).json({ error: "productId required" });

    const productObjId = toObjectId(productId);
    if (!productObjId)
      return res.status(400).json({ error: "Invalid productId" });

    // Optional validation: ensure product exists
    const product = await Product.findById(productObjId).select("price name");
    if (!product) return res.status(404).json({ error: "Product not found" });

    const userId = toObjectId(req.user._id);
    const quantity = Math.max(1, parseInt(qty || 1));

    // 1) Try to increment existing item's quantity atomically
    let updated = await Cart.findOneAndUpdate(
      { userId, "items.productId": productObjId },
      {
        $inc: { "items.$.quantity": quantity },
        $set: { updatedAt: Date.now() },
      },
      { new: true }
    ).populate("items.productId");

    if (updated) {
      return res.json(updated);
    }

    // 2) If item wasn't present, push new item; upsert the cart if needed
    updated = await Cart.findOneAndUpdate(
      { userId },
      {
        $push: { items: { productId: productObjId, quantity } },
        $set: { updatedAt: Date.now() },
      },
      { new: true, upsert: true }
    ).populate("items.productId");

    return res.json(updated);
  } catch (err) {
    console.error("addItem error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

exports.removeItem = async (req, res) => {
  try {
    if (!req.user)
      return res.status(401).json({ error: "Authentication required" });

    const { productId } = req.body;
    if (!productId)
      return res.status(400).json({ error: "productId required" });

    const productObjId = toObjectId(productId);
    if (!productObjId)
      return res.status(400).json({ error: "Invalid productId" });

    const userId = toObjectId(req.user._id);
    const cart = await Cart.findOne({ userId });
    if (!cart) return res.status(404).json({ error: "Cart not found" });

    cart.items = cart.items.filter(
      (it) => String(it.productId) !== String(productObjId)
    );
    cart.updatedAt = Date.now();
    await cart.save();

    const populated = await Cart.findById(cart._id).populate("items.productId");
    return res.json(populated);
  } catch (err) {
    console.error("removeItem error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

exports.updateItem = async (req, res) => {
  try {
    if (!req.user)
      return res.status(401).json({ error: "Authentication required" });

    const { productId, quantity } = req.body;
    if (!productId || quantity === undefined)
      return res.status(400).json({ error: "productId and quantity required" });

    const q = parseInt(quantity);
    if (isNaN(q) || q < 0)
      return res.status(400).json({ error: "Invalid quantity" });

    const productObjId = toObjectId(productId);
    if (!productObjId)
      return res.status(400).json({ error: "Invalid productId" });

    const userId = toObjectId(req.user._id);
    const cart = await Cart.findOne({ userId });
    if (!cart) return res.status(404).json({ error: "Cart not found" });

    const idx = cart.items.findIndex(
      (it) => String(it.productId) === String(productObjId)
    );
    if (idx === -1) return res.status(404).json({ error: "Item not in cart" });

    if (q === 0) cart.items.splice(idx, 1);
    else cart.items[idx].quantity = q;

    cart.updatedAt = Date.now();
    await cart.save();

    const populated = await Cart.findById(cart._id).populate("items.productId");
    return res.json(populated);
  } catch (err) {
    console.error("updateItem error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

exports.clearCart = async (req, res) => {
  try {
    if (!req.user)
      return res.status(401).json({ error: "Authentication required" });

    const userId = toObjectId(req.user._id);
    await Cart.deleteOne({ userId });
    return res.json({ ok: true, message: "Cart cleared" });
  } catch (err) {
    console.error("clearCart error", err);
    return res.status(500).json({ error: "Internal server error" });
  }
};

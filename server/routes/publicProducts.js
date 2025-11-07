// server/routes/publicProducts.js
// Public products API used by storefront pages.
// Supports:
//  - GET /api/products?category=Category%20Name
//  - GET /api/products/:slug  (slug -> category mapping)
//  - GET /api/products/id/:id (single product by mongo _id)
//  - GET /api/products        (all products)
// Added: accepts `q` or `search` query param, supports page & limit
// Added: normalizes product.image / product.images into absolute URLs using APP_ORIGIN

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");

// Ensure APP_ORIGIN points to the server origin so /uploads URLs resolve correctly.
// If you deploy behind a proxy, set process.env.APP_ORIGIN accordingly.
const APP_ORIGIN =
  process.env.APP_ORIGIN ||
  // prefer explicit server origin; default to localhost with server port
  `http://localhost:${process.env.PORT || 3001}`;

// safe require for models folder
function safeRequire(modelName) {
  try {
    const full = path.join(__dirname, "..", "models", modelName);
    if (fs.existsSync(full + ".js") || fs.existsSync(full)) {
      return require(full);
    }
  } catch (err) {
    console.warn("safeRequire failed for", modelName, err && err.message);
  }
  return null;
}

const Product = safeRequire("Product");

// canonical slug -> category mapping (edit as needed)
const CATEGORY_MAP = {
  "domestic-ro": "Domestic RO System",
  "domestic-spares": "Domestic Spares",
  "industrial-ro": "Industrial RO System",
  "industrial-spares": "Industrial Spares",
  "water-dispenser": "Water Dispenser",
  "other-products": "Other Products",
  "offer-products": "Offer Products",
};

// helper to safely build regex from input (escape user input)
function safeRegexFromString(s) {
  if (!s) return null;
  const esc = String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(esc, "i");
}

// Normalize product images and other small fields to be safe for the client.
// Returns a shallow-cloned product object with normalized image(s) and defaults.
function normalizeProductImages(product) {
  if (!product || typeof product !== "object") return product;
  // shallow clone to avoid mutating mongoose doc
  const p = Object.assign({}, product);

  // helper to convert possibly-relative url into absolute
  const makeAbsolute = (u) => {
    if (!u) return u;
    if (/^https?:\/\//i.test(u)) return u;
    // ensure starting slash
    const cleaned = u.startsWith("/") ? u : `/${u}`;
    return `${APP_ORIGIN}${cleaned}`;
  };

  if (typeof p.image === "string" && p.image.length > 0) {
    p.image = makeAbsolute(p.image);
  }

  if (Array.isArray(p.images)) {
    p.images = p.images.map((u) => (u ? makeAbsolute(u) : u));
  }

  // ensure simple price/stock fallback fields exist for client convenience
  p.price = typeof p.price !== "undefined" ? p.price : p.mrp ?? 0;
  p.stock = typeof p.stock !== "undefined" ? p.stock : 0;

  return p;
}

// helper to build query from req
function buildQuery(req) {
  const q = {};

  // category via query param
  if (req.query.category) q.category = req.query.category;

  // support both `q` and `search` params (client may send either)
  const searchTerm = (req.query.q || req.query.search || "").trim();
  if (searchTerm) {
    const re = safeRegexFromString(searchTerm);
    if (re)
      q.$or = [
        { name: re },
        { title: re },
        { description: re },
        { category: re },
        { brand: re },
      ];
  }

  // optional: only in-stock by default (client may pass inStock=false)
  if (req.query.inStock === "true") {
    q.stock = { $gt: 0 };
  } else {
    // default: show items with stock >= 0 (show zero stock too)
    q.stock = { $gte: 0 };
  }

  return q;
}

// GET /api/products
// Optional query: ?category=..., ?q=search or ?search=..., ?inStock=true, ?page=1, ?limit=50
router.get("/", async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });

    const q = buildQuery(req);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 200)));
    const skip = (page - 1) * limit;

    const [products, total] = await Promise.all([
      Product.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(q),
    ]);

    const normalized = products.map(normalizeProductImages);

    // return array and metadata for convenience
    return res.json({
      items: normalized,
      meta: { page, limit, total },
    });
  } catch (err) {
    console.error("GET /api/products error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/products/id/:id -> single product by MongoDB ObjectId
router.get("/id/:id", async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid product id" });
    }
    const p = await Product.findById(id).lean();
    if (!p) return res.status(404).json({ error: "Product not found" });
    return res.json(normalizeProductImages(p));
  } catch (err) {
    console.error("GET /api/products/id/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/products/:slug  -> map slug to category (keeps backward compatibility)
router.get("/:slug", async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });
    const slug = String(req.params.slug || "").toLowerCase();

    // if slug looks like an objectId -> fetch by id
    if (mongoose.Types.ObjectId.isValid(slug)) {
      const p = await Product.findById(slug).lean();
      if (!p) return res.status(404).json({ error: "Product not found" });
      return res.json(normalizeProductImages(p));
    }

    const category = CATEGORY_MAP[slug];
    if (!category) {
      // fallback: treat slug as category guess (e.g. industrial-ro -> "industrial ro")
      const guessed = slug.replace(/-/g, " ");
      const re = new RegExp(
        "^" + guessed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      const productsGuess = await Product.find({ category: re })
        .sort({ createdAt: -1 })
        .lean();
      if (productsGuess.length > 0)
        return res.json(productsGuess.map(normalizeProductImages));
      return res.status(404).json({ error: "Unknown category slug" });
    }
    const products = await Product.find({ category })
      .sort({ createdAt: -1 })
      .lean();
    return res.json(products.map(normalizeProductImages));
  } catch (err) {
    console.error("GET /api/products/:slug error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

// server/routes/publicProducts.js
// Public products API used by storefront pages.
// Supports:
//  - GET /api/products?category=Category%20Name   (category can be label or slug)
//  - GET /api/products/:slug  (slug -> category mapping, also matches slug stored in DB)
//  - GET /api/products/id/:id (single product by mongo _id)
//  - GET /api/products        (all products)
// Normalizes product.image / product.images into absolute URLs using per-request origin
// Prefer process.env.APP_ORIGIN when provided; otherwise derive from request (protocol + host).

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");

// If APP_ORIGIN set at deploy time, prefer it. Otherwise we'll derive from request.
const CONFIG_APP_ORIGIN = process.env.APP_ORIGIN || "";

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

// Build an origin string per-request: prefer CONFIG_APP_ORIGIN, otherwise derive from req
function getRequestOrigin(req) {
  if (CONFIG_APP_ORIGIN && CONFIG_APP_ORIGIN.trim().length) {
    return CONFIG_APP_ORIGIN.replace(/\/+$/, "");
  }
  if (req && req.protocol && req.get && req.get("host")) {
    return `${req.protocol}://${req.get("host")}`.replace(/\/+$/, "");
  }
  // fallback (should rarely happen on production)
  return `http://localhost:${process.env.PORT || 3001}`;
}

// Normalize product images and other small fields to be safe for the client.
// Accepts `req` so we can compute the correct origin dynamically.
function normalizeProductImages(product, req) {
  if (!product || typeof product !== "object") return product;
  // shallow clone to avoid mutating mongoose doc
  const p = Object.assign({}, product);

  const originBase = getRequestOrigin(req);

  // helper to convert possibly-relative url into absolute
  const makeAbsolute = (u) => {
    if (!u) return u;
    const s = String(u).trim();
    // already absolute
    if (/^https?:\/\//i.test(s)) return s;
    // ensure starting slash
    const cleaned = s.startsWith("/") ? s : `/${s}`;
    return `${originBase}${cleaned}`;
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
// NOTE: category query param accepts either the human label ("Domestic RO System")
// or the slug ("domestic-ro") — we construct an $or accordingly.
function buildQuery(req) {
  const q = {};

  // category via query param: accept slug or label
  if (req.query.category) {
    const cat = String(req.query.category || "").trim();
    const or = [];

    // if cat matches a known slug key, add mapped label
    const mapped = CATEGORY_MAP[cat.toLowerCase()];
    if (mapped) or.push({ category: mapped });

    // always add category equal to provided string (handles slug stored directly in DB)
    or.push({ category: cat });

    // also add regex fallback to be tolerant (case-insensitive)
    try {
      const catRe = safeRegexFromString(cat);
      if (catRe) or.push({ category: catRe });
    } catch (e) {}

    if (or.length) q.$or = or;
  }

  // support both `q` and `search` params (client may send either)
  const searchTerm = (req.query.q || req.query.search || "").trim();
  if (searchTerm) {
    const re = safeRegexFromString(searchTerm);
    if (re)
      q.$or = (q.$or || []).concat([
        { name: re },
        { title: re },
        { description: re },
        { category: re },
        { brand: re },
      ]);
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

    const normalized = products.map((p) => normalizeProductImages(p, req));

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
    return res.json(normalizeProductImages(p, req));
  } catch (err) {
    console.error("GET /api/products/id/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/products/:slug  -> map slug to category (keeps backward compatibility)
// Updated: will match products where category equals mapped label OR equals the slug value,
// falling back to regex matches and name/description scan.
router.get("/:slug", async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });
    const slug = String(req.params.slug || "").toLowerCase();

    // if slug looks like an objectId -> fetch by id
    if (mongoose.Types.ObjectId.isValid(slug)) {
      const p = await Product.findById(slug).lean();
      if (!p) return res.status(404).json({ error: "Product not found" });
      return res.json(normalizeProductImages(p, req));
    }

    // 1) Try direct matching: mapped label OR slug value stored in DB
    const mappedLabel = CATEGORY_MAP[slug];
    let products = [];
    try {
      const orClauses = [];
      if (mappedLabel) orClauses.push({ category: mappedLabel });
      // include slug match (in case DB stores slug directly)
      orClauses.push({ category: slug });

      // also attempt case-insensitive regex on category
      const catRe = safeRegexFromString(slug.replace(/-/g, " "));
      if (catRe) orClauses.push({ category: catRe });

      products = await Product.find({ $or: orClauses })
        .sort({ createdAt: -1 })
        .lean();
    } catch (e) {
      products = [];
    }

    if (products && products.length > 0) {
      return res.json(products.map((p) => normalizeProductImages(p, req)));
    }

    // 2) fallback: treat slug as category guess (e.g. industrial-ro -> "industrial ro")
    const guessed = slug.replace(/-/g, " ");
    const re = new RegExp(
      "^" + guessed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i"
    );
    const productsGuess = await Product.find({ category: re })
      .sort({ createdAt: -1 })
      .lean();
    if (productsGuess.length > 0)
      return res.json(productsGuess.map((p) => normalizeProductImages(p, req)));

    // 3) last-ditch: scan name/description for the guessed words
    const altRe = safeRegexFromString(guessed);
    if (altRe) {
      const alt = await Product.find({
        $or: [{ name: altRe }, { description: altRe }],
      })
        .sort({ createdAt: -1 })
        .limit(200)
        .lean();
      if (alt && alt.length) return res.json(alt.map((p) => normalizeProductImages(p, req)));
    }

    return res.status(404).json({ error: "Unknown category slug" });
  } catch (err) {
    console.error("GET /api/products/:slug error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

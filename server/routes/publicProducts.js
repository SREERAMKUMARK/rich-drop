// server/routes/publicProducts.js
// Public products API used by storefront pages.
// Normalizes product.image / product.images into absolute URLs using per-request origin
// Supports S3 keys via S3_BASE_URL or local /uploads paths.

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");

// Prefer explicit APP_ORIGIN if provided at deploy time
const CONFIG_APP_ORIGIN = (process.env.APP_ORIGIN || "").trim();

// If you store images in S3, set S3_BASE_URL to e.g. "https://your-bucket.s3.amazonaws.com"
const S3_BASE = (process.env.S3_BASE_URL || "").replace(/\/+$/, "");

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
  if (CONFIG_APP_ORIGIN && CONFIG_APP_ORIGIN.length) {
    return CONFIG_APP_ORIGIN.replace(/\/+$/, "");
  }

  // Try to use forwarded headers (Render / proxies)
  try {
    const proto = (req && (req.headers["x-forwarded-proto"] || req.protocol)) || "http";
    const host = (req && (req.headers["x-forwarded-host"] || (req.get && req.get("host")))) || null;
    if (proto && host) {
      return `${proto}://${host}`.replace(/\/+$/, "");
    }
  } catch (e) {
    // ignore and fallback
  }

  // fallback local
  return `http://localhost:${process.env.PORT || 3001}`;
}

// Normalize product images and other small fields to be safe for the client.
// Accepts `req` so we can compute the correct origin dynamically.
function normalizeProductImages(product, req) {
  if (!product || typeof product !== "object") return product;
  const p = Object.assign({}, product); // shallow clone

  const originBase = getRequestOrigin(req);

  // helper to convert possibly-relative url into absolute
  const makeAbsolute = (u) => {
    if (!u) return u;
    const s = String(u).trim();

    // if already absolute URL, return as-is
    if (/^https?:\/\//i.test(s)) return s;

    // If S3 base configured, treat value as an object key (e.g. 'products/xxx.jpg' or '/products/xxx.jpg')
    if (S3_BASE) {
      const cleaned = s.startsWith("/") ? s.slice(1) : s;
      return `${S3_BASE}/${cleaned}`;
    }

    // If path looks like uploads (with or without leading slash), ensure leading slash and use server origin
    const cleaned = s.startsWith("/") ? s : `/${s}`;
    return `${originBase}${cleaned}`;
  };

  if (typeof p.image === "string" && p.image.length > 0) {
    p.image = makeAbsolute(p.image);
  }

  if (Array.isArray(p.images)) {
    p.images = p.images.map((u) => (u ? makeAbsolute(u) : u));
  }

  // convenience fallbacks
  p.price = typeof p.price !== "undefined" ? p.price : p.mrp ?? 0;
  p.stock = typeof p.stock !== "undefined" ? p.stock : 0;

  return p;
}

// helper to build query from req
function buildQuery(req) {
  const q = {};

  // category via query param: accept slug or label
  if (req.query.category) {
    const cat = String(req.query.category || "").trim();
    const or = [];

    const mapped = CATEGORY_MAP[cat.toLowerCase()];
    if (mapped) or.push({ category: mapped });
    or.push({ category: cat });

    const catRe = safeRegexFromString(cat);
    if (catRe) or.push({ category: catRe });

    if (or.length) q.$or = or;
  }

  // support both `q` and `search` params (client may send either)
  const searchTerm = (req.query.q || req.query.search || "").trim();
  if (searchTerm) {
    const re = safeRegexFromString(searchTerm);
    if (re) {
      q.$or = (q.$or || []).concat([
        { name: re },
        { title: re },
        { description: re },
        { category: re },
        { brand: re },
      ]);
    }
  }

  // optional: only in-stock by default (client may pass inStock=false)
  if (req.query.inStock === "true") {
    q.stock = { $gt: 0 };
  } else {
    q.stock = { $gte: 0 };
  }

  return q;
}

// GET /api/products
router.get("/", async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const q = buildQuery(req);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 200)));
    const skip = (page - 1) * limit;

    const [products, total] = await Promise.all([
      Product.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Product.countDocuments(q),
    ]);

    const normalized = products.map((p) => normalizeProductImages(p, req));
    return res.json({ items: normalized, meta: { page, limit, total } });
  } catch (err) {
    console.error("GET /api/products error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/products/id/:id
router.get("/id/:id", async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid product id" });
    const p = await Product.findById(id).lean();
    if (!p) return res.status(404).json({ error: "Product not found" });
    return res.json(normalizeProductImages(p, req));
  } catch (err) {
    console.error("GET /api/products/id/:id error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

// GET /api/products/:slug
router.get("/:slug", async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });
    const slug = String(req.params.slug || "").toLowerCase();

    // if slug looks like an objectId -> fetch by id
    if (mongoose.Types.ObjectId.isValid(slug)) {
      const p = await Product.findById(slug).lean();
      if (!p) return res.status(404).json({ error: "Product not found" });
      return res.json(normalizeProductImages(p, req));
    }

    // try mapping
    const mappedLabel = CATEGORY_MAP[slug];
    let products = [];
    try {
      const orClauses = [];
      if (mappedLabel) orClauses.push({ category: mappedLabel });
      orClauses.push({ category: slug });
      const catRe = safeRegexFromString(slug.replace(/-/g, " "));
      if (catRe) orClauses.push({ category: catRe });

      products = await Product.find({ $or: orClauses }).sort({ createdAt: -1 }).lean();
    } catch (e) {
      products = [];
    }

    if (products && products.length > 0) {
      return res.json(products.map((p) => normalizeProductImages(p, req)));
    }

    // fallback: guess
    const guessed = slug.replace(/-/g, " ");
    const re = new RegExp("^" + guessed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const productsGuess = await Product.find({ category: re }).sort({ createdAt: -1 }).lean();
    if (productsGuess.length > 0) return res.json(productsGuess.map((p) => normalizeProductImages(p, req)));

    // last ditch scan name/description
    const altRe = safeRegexFromString(guessed);
    if (altRe) {
      const alt = await Product.find({ $or: [{ name: altRe }, { description: altRe }] }).sort({ createdAt: -1 }).limit(200).lean();
      if (alt && alt.length) return res.json(alt.map((p) => normalizeProductImages(p, req)));
    }

    return res.status(404).json({ error: "Unknown category slug" });
  } catch (err) {
    console.error("GET /api/products/:slug error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

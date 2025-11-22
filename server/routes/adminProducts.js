// server/routes/adminProducts.js
// Cloudinary-only admin product routes (Option B)
// - No local filesystem uploads
// - Accepts JSON payloads with absolute Cloudinary URLs in `images` / `image`
// - Optionally deletes assets from Cloudinary if API credentials are present

const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
require("dotenv").config();

// Cloudinary SDK (optional - only used if API keys present)
let cloudinary = null;
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || "";
const CLOUD_KEY = process.env.CLOUDINARY_API_KEY || "";
const CLOUD_SECRET = process.env.CLOUDINARY_API_SECRET || "";

if (CLOUD_NAME && CLOUD_KEY && CLOUD_SECRET) {
  try {
    cloudinary = require("cloudinary").v2;
    cloudinary.config({
      cloud_name: CLOUD_NAME,
      api_key: CLOUD_KEY,
      api_secret: CLOUD_SECRET,
      secure: true,
    });
  } catch (e) {
    console.warn("cloudinary SDK unavailable:", e && e.message);
    cloudinary = null;
  }
}

// Safe require helper (same pattern you used elsewhere)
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

// attempt to load requireAuth middleware; fallback to no-op if missing
let requireAuth = (req, res, next) => next();
try {
  // eslint-disable-next-line global-require
  const m = require("../middleware/auth");
  if (m && m.requireAuth) requireAuth = m.requireAuth;
} catch (e) {
  // no-op
}

// helper: ensure "admin" role if req.user exists
function requireAdmin(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (req.user.role === "admin" || req.user.isAdmin) return next();
    return res.status(403).json({ error: "Admin access required" });
  } catch (e) {
    return res.status(500).json({ error: "Server error" });
  }
}

// Realtime helper - same pattern as before (prefer utils/realtime)
function getRealtime(app) {
  try {
    const rtPath = path.join(__dirname, "..", "utils", "realtime");
    if (fs.existsSync(rtPath + ".js") || fs.existsSync(rtPath)) {
      const realtime = require(rtPath)(app);
      if (realtime) return realtime;
    }
  } catch (e) {
    // ignore
  }

  const io = app && app.get ? app.get("io") : null;
  if (io) {
    return {
      emitToAdmins: (ev, payload) => {
        try {
          io.to("admins").emit(ev, payload);
        } catch (e) {
          console.warn("emitToAdmins failed", e && e.message);
        }
      },
      emitToAll: (ev, payload) => {
        try {
          io.emit(ev, payload);
        } catch (e) {
          console.warn("emitToAll failed", e && e.message);
        }
      },
    };
  }
  return null;
}

/* ---------- Cloudinary helpers ---------- */

// attempt to extract a Cloudinary public_id from a Cloudinary URL.
// Works with typical Cloudinary secure URLs: https://res.cloudinary.com/<cloud>/image/upload/v123456/.../public_id.ext
function getCloudinaryPublicId(url) {
  if (!url || typeof url !== "string") return null;
  try {
    const u = new URL(url);
    // pathname like /<cloud>/image/upload/v123456/folder/subfolder/public_id.jpg
    const parts = u.pathname.split("/");
    // find "upload" index and take everything after it (skip version if present)
    const uploadIndex = parts.findIndex((p) => p === "upload");
    if (uploadIndex === -1) return null;
    const afterUpload = parts.slice(uploadIndex + 1); // may start with v12345
    // remove v<digits> if present
    if (afterUpload.length && /^v\d+$/i.test(afterUpload[0])) {
      afterUpload.shift();
    }
    if (!afterUpload.length) return null;
    // join rest and remove file extension
    const joined = afterUpload.join("/");
    const publicIdWithExt = joined;
    const ext = path.extname(publicIdWithExt) || "";
    const publicId = ext ? publicIdWithExt.slice(0, -ext.length) : publicIdWithExt;
    return publicId;
  } catch (e) {
    // fallback: try to parse by regex
    const m = url.match(/\/image\/upload\/(?:v\d+\/)?(.+)\.[a-z0-9]+$/i);
    if (m && m[1]) return m[1];
    return null;
  }
}

// delete single Cloudinary asset by absolute URL (if API keys available)
// returns true if deletion attempted and succeeded or false if failed/not attempted
async function deleteCloudinaryByUrl(url) {
  if (!cloudinary) return false;
  try {
    const publicId = getCloudinaryPublicId(url);
    if (!publicId) return false;
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    return true;
  } catch (e) {
    console.warn("Cloudinary delete failed for", url, e && e.message);
    return false;
  }
}

/* ---------- normalization & helpers ---------- */

// Build request origin - prefer process.env.APP_ORIGIN if defined, otherwise derive from req
function getRequestOrigin(req) {
  const configured = (process.env.APP_ORIGIN || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (req && req.protocol && req.get) {
    const host = req.get("host");
    if (host) return `${req.protocol}://${host}`.replace(/\/+$/, "");
  }
  return `http://localhost:${process.env.PORT || 3001}`;
}

// Normalize product object to ensure images[] and image exist and keep absolute Cloudinary URLs intact.
function normalizeProduct(p, req = null) {
  if (!p) return p;
  const copy = { ...p };

  try {
    // Images: ensure array of strings
    if (Array.isArray(copy.images)) {
      copy.images = copy.images.filter(Boolean).map((u) => String(u));
    } else if (copy.image && typeof copy.image === "string") {
      copy.images = [copy.image];
    } else {
      copy.images = copy.images || [];
    }

    // primary image
    if (copy.image && typeof copy.image === "string") {
      copy.image = copy.image;
    } else if (!copy.image && copy.images && copy.images.length) {
      copy.image = copy.images[0];
    } else {
      copy.image = copy.image || "";
    }

    // price/stock defaults
    copy.price = typeof copy.price !== "undefined" ? copy.price : copy.mrp ?? 0;
    copy.stock = typeof copy.stock !== "undefined" ? copy.stock : 0;
  } catch (e) {
    console.warn("normalizeProduct error", e && e.message);
  }
  return copy;
}

/* ---------- ROUTES ---------- */

// GET /api/admin/products - list all products
// Returns absolute image URLs stored in DB (Cloudinary absolute URLs)
router.get("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const q = {};
    if (req.query.category) q.category = req.query.category;
    if (req.query.q) {
      const re = new RegExp(req.query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      q.$or = [{ name: re }, { description: re }, { category: re }];
    }

    const list = await Product.find(q).sort({ createdAt: -1 }).lean();
    const norm = list.map((p) => normalizeProduct(p, req));

    return res.json(norm);
  } catch (err) {
    console.error("GET /api/admin/products error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/products - create product (JSON body expected)
// Accepts fields: name, description, price, mrp, stock, category, brand, rating, images (array), image (string)
router.post("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const fields = req.body || {};
    // Ensure images is an array of strings (absolute URLs)
    let images = [];
    if (Array.isArray(fields.images)) {
      images = fields.images.map((u) => (u ? String(u).trim() : "")).filter(Boolean);
    } else if (fields.images && typeof fields.images === "string") {
      // maybe comma-separated
      images = fields.images.split(",").map((s) => s.trim()).filter(Boolean);
    }

    if (!images.length && fields.image && typeof fields.image === "string") {
      images = [fields.image.trim()];
    }

    const productData = {
      name: fields.name || fields.title || "Untitled product",
      description: fields.description || "",
      price: fields.price ? Number(fields.price) : fields.mrp ? Number(fields.mrp) : 0,
      mrp: fields.mrp ? Number(fields.mrp) : undefined,
      stock: fields.stock ? Number(fields.stock) : 0,
      category: fields.category || "",
      brand: fields.brand || "",
      rating: fields.rating ? Number(fields.rating) : undefined,
      highlights: fields.highlights
        ? Array.isArray(fields.highlights)
          ? fields.highlights
          : typeof fields.highlights === "string"
          ? fields.highlights.split("|").map((s) => s.trim()).filter(Boolean)
          : []
        : [],
      // store absolute URLs (client should upload to Cloudinary and pass secure_url)
      images,
      image: images.length ? images[0] : (fields.image ? fields.image : ""),
    };

    const prod = new Product(productData);
    await prod.save();

    const outRaw = await Product.findById(prod._id).lean();
    const out = normalizeProduct(outRaw, req);

    // notify admins / frontend via realtime channel (send normalized product)
    try {
      const realtime = getRealtime(req.app);
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:product:changed", { action: "added", product: out });
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").emit("admin:product:changed", { action: "added", product: out });
        req.app.get("io").emit("product:created", out);
      }
    } catch (e) {
      console.warn("Realtime notify failed:", e && e.message);
    }

    return res.status(201).json(out);
  } catch (err) {
    console.error("POST /api/admin/products error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

// PUT /api/admin/products/:id - update product (JSON body expected)
// Accepts same fields as POST. To remove images, client should send `removeImages` as array or comma-separated string of absolute URLs (or public_id-like path).
router.put("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid product id" });

    const fields = req.body || {};
    const product = await Product.findById(id);
    if (!product) return res.status(404).json({ error: "Product not found" });

    if (fields.name !== undefined) product.name = fields.name;
    if (fields.description !== undefined) product.description = fields.description;
    if (fields.price !== undefined) product.price = Number(fields.price);
    if (fields.mrp !== undefined) product.mrp = Number(fields.mrp);
    if (fields.stock !== undefined) product.stock = Number(fields.stock);
    if (fields.category !== undefined) product.category = fields.category;
    if (fields.brand !== undefined) product.brand = fields.brand;
    if (fields.rating !== undefined) product.rating = Number(fields.rating);
    if (fields.highlights !== undefined) {
      product.highlights = Array.isArray(fields.highlights)
        ? fields.highlights
        : fields.highlights
        ? fields.highlights.split("|").map((s) => s.trim()).filter(Boolean)
        : [];
    }

    // Merge/replace images
    let images = Array.isArray(product.images) ? product.images.slice() : (product.image ? [product.image] : []);
    // If caller provided a new images array, replace images
    if (fields.images !== undefined) {
      if (Array.isArray(fields.images)) {
        images = fields.images.map((u) => (u ? String(u).trim() : "")).filter(Boolean);
      } else if (typeof fields.images === "string") {
        images = fields.images.split(",").map((s) => s.trim()).filter(Boolean);
      } else {
        images = [];
      }
    } else {
      // If a single image field provided, ensure it is first
      if (fields.image && typeof fields.image === "string") {
        images = [fields.image.trim(), ...images.filter((x) => x !== fields.image.trim())];
      }
    }

    // Handle removeImages (array or comma-separated string)
    let toRemove = [];
    if (fields.removeImages) {
      if (Array.isArray(fields.removeImages)) toRemove = fields.removeImages.map((s) => String(s).trim()).filter(Boolean);
      else if (typeof fields.removeImages === "string")
        toRemove = fields.removeImages.split(",").map((s) => s.trim()).filter(Boolean);
    }

    // If there are images to remove, attempt Cloudinary deletion (if supported) and remove from array
    if (toRemove.length) {
      // Attempt to delete remote assets when possible
      for (const removeUrl of toRemove) {
        // if the URL is a Cloudinary url and we have API creds, delete remote asset
        if (cloudinary && removeUrl && removeUrl.includes(`res.cloudinary.com/${CLOUD_NAME}`)) {
          // best effort
          await deleteCloudinaryByUrl(removeUrl);
        }
      }
      // filter out removed from images list (match by full URL)
      images = images.filter((u) => u && !toRemove.includes(u));
    }

    product.images = images;
    product.image = product.images && product.images.length ? product.images[0] : (fields.image || "");

    product.updatedAt = Date.now();
    await product.save();

    const outRaw = await Product.findById(product._id).lean();
    const out = normalizeProduct(outRaw, req);

    // realtime notify (send normalized product)
    try {
      const realtime = getRealtime(req.app);
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:product:changed", { action: "updated", product: out });
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").emit("admin:product:changed", { action: "updated", product: out });
        req.app.get("io").emit("product:updated", out);
      }
    } catch (e) {
      console.warn("Realtime notify failed:", e && e.message);
    }

    return res.json(out);
  } catch (err) {
    console.error("PUT /api/admin/products/:id error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

// DELETE /api/admin/products/:id - delete product and attempt to delete cloudinary assets (if API creds present)
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid product id" });

    const product = await Product.findById(id);
    if (!product) return res.status(404).json({ error: "Product not found" });

    // gather images to delete
    const imagesToDelete = Array.isArray(product.images) ? product.images.slice() : (product.image ? [product.image] : []);

    // delete product from DB
    await product.remove();

    // attempt to delete remote cloudinary assets (best-effort)
    if (cloudinary && imagesToDelete && imagesToDelete.length) {
      for (const url of imagesToDelete) {
        if (url && String(url).includes(`res.cloudinary.com/${CLOUD_NAME}`)) {
          try {
            await deleteCloudinaryByUrl(url);
          } catch (e) {
            console.warn("Failed to delete cloudinary asset:", url, e && e.message);
          }
        }
      }
    }

    try {
      const realtime = getRealtime(req.app);
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:product:changed", { action: "removed", product: { _id: id } });
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").emit("admin:product:changed", { action: "removed", product: { _id: id } });
        req.app.get("io").emit("product:deleted", { _id: id });
      }
    } catch (e) {
      console.warn("Realtime notify failed:", e && e.message);
    }

    return res.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/products/:id error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

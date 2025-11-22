const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const mongoose = require("mongoose");
require("dotenv").config();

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

// create uploads folder for product images
const UPLOAD_DIR = path.join(process.cwd(), "uploads", "products");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// multer storage config (disk)
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    const safeName = (file.originalname || "file")
      .replace(/[^a-z0-9.\-_]/gi, "_")
      .slice(0, 200);
    const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}-${safeName}`;
    cb(null, name);
  },
});

// File filter: accept image MIME types
function fileFilter(req, file, cb) {
  if (!file || !file.mimetype || !file.mimetype.startsWith("image/")) {
    return cb(new Error("Only image files are allowed for product images"), false);
  }
  cb(null, true);
}

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
  fileFilter,
});

// realtime helper: prefer utils/realtime(req.app) if present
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

// Helper: remove local files by path array (input array of file names or absolute paths)
async function removeFiles(files = []) {
  for (const file of files) {
    try {
      const full = path.isAbsolute(file)
        ? file
        : path.join(UPLOAD_DIR, path.basename(file));
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch (err) {
      console.warn("removeFiles error", err && err.message);
    }
  }
}

// Helper: convert stored file name -> public path served from /uploads/products/...
function productImagePathFilename(filename) {
  if (!filename) return null;
  return `/uploads/products/${path.basename(filename)}`;
}

/**
 * isAbsoluteUrl
 * returns true if value is an absolute http(s) or protocol-relative URL
 */
function isAbsoluteUrl(u) {
  return /^(?:https?:)?\/\//i.test(String(u || ""));
}

/**
 * normalizeImage
 * - if value is an absolute Cloudinary/S3/external URL -> return as-is (store absolute URL)
 * - if value is an absolute URL that appears to be our own server's uploads path -> convert to /uploads/products/<basename>
 * - if value is bare filename or uploads/... -> return /uploads/products/<basename>
 */
function normalizeImage(u) {
  if (!u) return u;
  const s = String(u).trim();
  if (s === "") return s;

  // Absolute URL or protocol-relative
  if (isAbsoluteUrl(s)) {
    try {
      // Use URL parsing where possible. For protocol-relative, prefix with http: to parse safely.
      const parsed = s.startsWith("//") ? new URL(`http:${s}`) : new URL(s);
      const appOrigin = (process.env.APP_ORIGIN || "").replace(/\/+$/, "");
      // If APP_ORIGIN is set and matches the parsed origin, convert to local /uploads path
      if (appOrigin) {
        try {
          // normalize both to comparable forms (scheme + host)
          const configured = new URL(appOrigin).origin;
          if (parsed.origin === configured) {
            return `/uploads/products/${path.basename(parsed.pathname)}`;
          }
        } catch (e) {
          // if APP_ORIGIN isn't parseable, fall back to simple contains check
          if (parsed.href.includes(appOrigin)) {
            return `/uploads/products/${path.basename(parsed.pathname)}`;
          }
        }
      }
      // Otherwise keep external absolute URL unchanged (Cloudinary / S3 / CDN)
      return s;
    } catch (e) {
      // If parsing fails, fall back to returning the URL unchanged (safer)
      return s;
    }
  }

  // if already starts with '/uploads/', keep it (we will save that path)
  if (s.startsWith("/uploads/")) return s;

  // if starts with 'uploads/' normalize to '/uploads/...'
  if (s.startsWith("uploads/")) return `/${s}`;

  // bare filename -> save under /uploads/products/<basename>
  return `/uploads/products/${path.basename(s)}`;
}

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

// Normalize product object (returns shallow copy).
// If options.absolute = true, convert stored local '/uploads/...' to absolute URLs using APP_ORIGIN or request host.
// Absolute external URLs stored in DB are returned unchanged.
function normalizeProduct(p, req = null, options = { absolute: false }) {
  if (!p) return p;
  const copy = { ...p };

  try {
    // Normalize images array / image property
    if (Array.isArray(copy.images) && copy.images.length) {
      copy.images = copy.images.map((u) => normalizeImage(u));
    } else {
      copy.images = Array.isArray(copy.images) ? copy.images : [];
    }

    if (copy.image && typeof copy.image === "string") {
      copy.image = normalizeImage(copy.image);
    } else if (!copy.image && copy.images && copy.images.length) {
      copy.image = copy.images[0];
    }

    // price/stock defaults
    copy.price = typeof copy.price !== "undefined" ? copy.price : copy.mrp ?? 0;
    copy.stock = typeof copy.stock !== "undefined" ? copy.stock : 0;

    // if absolute requested, build full URLs for local paths only
    if (options && options.absolute) {
      const origin = getRequestOrigin(req);
      if (copy.image && typeof copy.image === "string") {
        // if image is already an absolute URL, leave it
        if (!isAbsoluteUrl(copy.image)) {
          copy.image = origin + (copy.image.startsWith("/") ? copy.image : `/${copy.image}`);
        }
      }
      if (Array.isArray(copy.images)) {
        copy.images = copy.images.map((im) =>
          im ? (isAbsoluteUrl(im) ? im : origin + (im.startsWith("/") ? im : `/${im}`)) : im
        );
      }
    }
  } catch (e) {
    console.warn("normalizeProduct error", e && e.message);
  }
  return copy;
}

// ---------- ROUTES ----------

// GET /api/admin/products - list all products
// By default respond with absolute image URLs (admin UI expects usable absolute URLs).
// Client can pass ?absolute=false to receive relative '/uploads/...' paths.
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
    // default absolute = true for admin endpoints; allow explicit override via query
    const absolute = typeof req.query.absolute === "undefined" ? true : String(req.query.absolute).toLowerCase() === "true";
    const norm = list.map((p) => normalizeProduct(p, req, { absolute }));

    return res.json(norm);
  } catch (err) {
    console.error("GET /api/admin/products error:", err && err.stack ? err.stack : err);
    return res.status(500).json({ error: "Server error" });
  }
});

/**
 * POST /api/admin/products
 *
 * Supports two flows:
 * 1) application/json (client has already uploaded images to Cloudinary or other CDN)
 *    - body: { name, description, price, stock, category, image, images: [absolute URLs or relative paths] }
 *    - server stores provided values directly. Absolute external URLs (Cloudinary/S3/etc) are stored as-is.
 *
 * 2) multipart/form-data (legacy)
 *    - files uploaded in `images[]` are saved to /uploads/products and DB stores internal /uploads/products/<basename> paths.
 */
router.post(
  "/",
  requireAuth,
  requireAdmin,
  // multer middleware is safe to attach but we'll only use files when Content-Type is multipart/form-data
  upload.array("images", 8),
  async (req, res) => {
    try {
      if (!Product) return res.status(500).json({ error: "Product model missing" });

      // JSON flow (client already uploaded to Cloudinary/CDN)
      const isJson = req.is("application/json") || (req.headers["content-type"] || "").includes("application/json");
      let productData = {};

      if (isJson) {
        const fields = req.body || {};
        // images may be an array or comma-joined string
        let imagesRaw = fields.images || [];
        if (typeof imagesRaw === "string") {
          try {
            imagesRaw = JSON.parse(imagesRaw);
          } catch (e) {
            imagesRaw = imagesRaw.split(",").map((s) => s.trim()).filter(Boolean);
          }
        }
        imagesRaw = Array.isArray(imagesRaw) ? imagesRaw : [];

        productData = {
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
          // For JSON flow, store images exactly as provided (preserve absolute URLs)
          images: imagesRaw.map((u) => (isAbsoluteUrl(u) ? u : normalizeImage(u))),
        };

        if (productData.images && productData.images.length) {
          productData.image = productData.images[0];
        } else if (fields.image) {
          productData.image = isAbsoluteUrl(fields.image) ? fields.image : normalizeImage(fields.image);
        }
      } else {
        // multipart flow (files present on disk)
        const fields = req.body || {};
        const files = req.files || [];

        productData = {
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
          images: (files || []).map((f) => productImagePathFilename(f.filename)),
        };

        if (productData.images && productData.images.length) {
          productData.image = productData.images[0];
        } else if (fields.image) {
          productData.image = /^\/uploads\//.test(fields.image) ? fields.image : productImagePathFilename(fields.image) || fields.image;
        }
      }

      const prod = new Product(productData);
      await prod.save();

      const outRaw = await Product.findById(prod._id).lean();
      // default admin responses to absolute URLs
      const absolute = typeof req.query.absolute === "undefined" ? true : String(req.query.absolute).toLowerCase() === "true";
      const out = normalizeProduct(outRaw, req, { absolute });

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
  }
);

/**
 * PUT /api/admin/products/:id
 *
 * Accepts both JSON updates (application/json) and multipart/form-data (with new files).
 * For JSON flow: images can be absolute URLs (Cloudinary) or local paths; we preserve absolute URLs.
 * removeImages parameter (JSON array or comma-string) will remove matching stored entries and clean local files when applicable.
 */
router.put(
  "/:id",
  requireAuth,
  requireAdmin,
  upload.array("images", 8),
  async (req, res) => {
    try {
      if (!Product) return res.status(500).json({ error: "Product model missing" });

      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid product id" });

      const product = await Product.findById(id);
      if (!product) return res.status(404).json({ error: "Product not found" });

      const isJson = req.is("application/json") || (req.headers["content-type"] || "").includes("application/json");

      if (isJson) {
        // JSON update flow
        const fields = req.body || {};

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

        // images may be an array or a JSON/string
        let imagesIncoming = fields.images || [];
        if (typeof imagesIncoming === "string") {
          try {
            imagesIncoming = JSON.parse(imagesIncoming);
          } catch {
            imagesIncoming = imagesIncoming.split(",").map((s) => s.trim()).filter(Boolean);
          }
        }
        imagesIncoming = Array.isArray(imagesIncoming) ? imagesIncoming : [];

        // Preserve absolute URLs as-is; normalize other values
        const normalizedIncoming = imagesIncoming.map((u) => (isAbsoluteUrl(u) ? u : normalizeImage(u)));

        // Replace product.images entirely (JSON flow treats images as authoritative)
        product.images = normalizedIncoming;

        // primary image
        if (fields.image !== undefined) {
          product.image = isAbsoluteUrl(fields.image) ? fields.image : normalizeImage(fields.image);
        } else if ((!product.image || product.image === "") && product.images && product.images.length) {
          product.image = product.images[0];
        }

        // handle removeImages (if any) for removing local files (only affects local '/uploads/products/...' entries)
        if (fields.removeImages) {
          let toRemove = fields.removeImages;
          if (typeof toRemove === "string") {
            try {
              toRemove = JSON.parse(toRemove);
            } catch {
              toRemove = toRemove.split(",").map((s) => s.trim()).filter(Boolean);
            }
          }
          toRemove = Array.isArray(toRemove) ? toRemove : [toRemove];
          if (toRemove.length) {
            // Remove matching entries from product.images
            product.images = (product.images || []).filter((u) => {
              if (!u) return false;
              if (toRemove.includes(u)) return false;
              // also match by basename
              const bn = path.basename(u);
              if (toRemove.includes(bn)) return false;
              return true;
            });

            // remove local files for any toRemove that appear to be local paths
            const basenames = toRemove.map((t) => path.basename(String(t)));
            const filesToUnlink = basenames.map((b) => path.join(UPLOAD_DIR, b));
            await removeFiles(filesToUnlink);
          }
        }
      } else {
        // multipart/form-data flow (files stored on disk)
        const fields = req.body || {};
        const files = req.files || [];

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

        if (!Array.isArray(product.images)) product.images = [];
        const newImagePaths = files.map((f) => productImagePathFilename(f.filename));
        if (newImagePaths.length) product.images = [...newImagePaths, ...product.images];

        if (fields.removeImages) {
          const toRemove = Array.isArray(fields.removeImages) ? fields.removeImages : String(fields.removeImages).split(",").map((s) => s.trim()).filter(Boolean);
          if (toRemove.length) {
            product.images = (product.images || []).filter((u) => !toRemove.includes(u) && !toRemove.includes(path.basename(u)));
            const basenames = toRemove.map((t) => path.basename(t));
            const filesToUnlink = basenames.map((b) => path.join(UPLOAD_DIR, b));
            await removeFiles(filesToUnlink);
          }
        }

        if (fields.image) {
          product.image = fields.image.startsWith("/uploads/") ? fields.image : productImagePathFilename(fields.image);
        } else if ((!product.image || product.image === "") && product.images && product.images.length) {
          product.image = product.images[0];
        }
      }

      product.updatedAt = Date.now();
      await product.save();

      const outRaw = await Product.findById(product._id).lean();
      // default admin responses to absolute URLs
      const absolute = typeof req.query.absolute === "undefined" ? true : String(req.query.absolute).toLowerCase() === "true";
      const out = normalizeProduct(outRaw, req, { absolute });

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
  }
);

// DELETE /api/admin/products/:id - delete product and associated images
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product) return res.status(500).json({ error: "Product model missing" });

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "Invalid product id" });

    const product = await Product.findById(id);
    if (!product) return res.status(404).json({ error: "Product not found" });

    // gather basenames for any stored local paths
    const imagesToDelete = (product.images || [])
      .map((u) => {
        if (!u) return null;
        if (isAbsoluteUrl(u)) {
          // external URL (Cloudinary/S3) - do not attempt filesystem delete
          return null;
        }
        return path.basename(u);
      })
      .filter(Boolean);

    if (product.image && typeof product.image === "string" && !isAbsoluteUrl(product.image)) {
      imagesToDelete.push(path.basename(product.image));
    }

    await product.remove();

    const filesToUnlink = imagesToDelete.map((b) => path.join(UPLOAD_DIR, b));
    await removeFiles(filesToUnlink);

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

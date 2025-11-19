// server/routes/adminProducts.js
const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const mongoose = require("mongoose");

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
    // if no user context, requireAuth should have prevented this; return 401 to be safe
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }
    // allow if role === 'admin' or isAdmin flag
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
    // unique filename: timestamp-random-originalname (sanitized)
    const safeName = (file.originalname || "file")
      .replace(/[^a-z0-9.\-_]/gi, "_")
      .slice(0, 200);
    const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}-${safeName}`;
    cb(null, name);
  },
});

// File filter: accept any image MIME type (image/*) — supports jpg/png/webp/gif/svg
function fileFilter(req, file, cb) {
  if (!file || !file.mimetype || !file.mimetype.startsWith("image/")) {
    return cb(
      new Error("Only image files are allowed for product images"),
      false
    );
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
    // if you have server/utils/realtime that returns { emitToAdmins, emitToUser, emitAll... }
    // require it with (app) signature
    const rtPath = path.join(__dirname, "..", "utils", "realtime");
    if (fs.existsSync(rtPath + ".js") || fs.existsSync(rtPath)) {
      const realtime = require(rtPath)(app);
      if (realtime) return realtime;
    }
  } catch (e) {
    // ignore
  }

  // fallback to raw io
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
  // store relative path as '/uploads/products/<filename>'
  return `/uploads/products/${path.basename(filename)}`;
}

/**
 * normalizeImage
 * - if value is already '/uploads/...' -> keep
 * - if absolute URL -> extract basename and return '/uploads/products/<basename>'
 * - if bare filename -> return '/uploads/products/<basename>'
 */
function normalizeImage(u) {
  if (!u) return u;
  const s = String(u).trim();
  if (s === "") return s;

  // already good
  if (s.startsWith("/uploads/")) return s;

  // absolute URL -> extract basename
  try {
    // handle protocol-relative too //host/...
    if (/^(https?:)?\/\//i.test(s)) {
      const basename = path.basename(new URL(s, "http://example.com").pathname);
      return `/uploads/products/${basename}`;
    }
  } catch (e) {
    // fallback to path.basename
    const basename = path.basename(s);
    if (basename) return `/uploads/products/${basename}`;
  }

  // starts with 'uploads/' -> normalize to '/uploads/...'
  if (s.startsWith("uploads/")) return `/${s}`;

  // otherwise treat as a filename or other path -> basename
  return `/uploads/products/${path.basename(s)}`;
}

// Normalize product object (returns shallow copy)
function normalizeProduct(p) {
  if (!p) return p;
  const copy = { ...p };
  try {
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
  } catch (e) {
    // Be defensive: if normalization fails, just return original fields
    console.warn("normalizeProduct error", e && e.message);
  }
  return copy;
}

// ---------- ROUTES ----------

// GET /api/admin/products - list all products
router.get("/", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });

    const q = {};
    // optional filters for admin listing
    if (req.query.category) q.category = req.query.category;
    if (req.query.q) {
      const re = new RegExp(
        req.query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        "i"
      );
      q.$or = [{ name: re }, { description: re }, { category: re }];
    }
    const list = await Product.find(q).sort({ createdAt: -1 }).lean();

    // normalize image fields to public URLs if they are stored as filenames or absolute URLs
    const norm = list.map((p) => normalizeProduct(p));

    return res.json(norm);
  } catch (err) {
    console.error("GET /api/admin/products error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/products - create product (multipart form: images[])
router.post(
  "/",
  requireAuth,
  requireAdmin,
  upload.array("images", 8),
  async (req, res) => {
    try {
      if (!Product)
        return res.status(500).json({ error: "Product model missing" });

      const fields = req.body || {};
      const files = req.files || [];

      // create product doc
      const productData = {
        name: fields.name || fields.title || "Untitled product",
        description: fields.description || "",
        price: fields.price
          ? Number(fields.price)
          : fields.mrp
          ? Number(fields.mrp)
          : 0,
        mrp: fields.mrp ? Number(fields.mrp) : undefined,
        stock: fields.stock ? Number(fields.stock) : 0,
        category: fields.category || "",
        brand: fields.brand || "",
        rating: fields.rating ? Number(fields.rating) : undefined,
        highlights: fields.highlights
          ? Array.isArray(fields.highlights)
            ? fields.highlights
            : typeof fields.highlights === "string"
            ? fields.highlights
                .split("|")
                .map((s) => s.trim())
                .filter(Boolean)
            : []
          : [],
        // images stored as public relative paths
        images: (files || []).map((f) => productImagePathFilename(f.filename)),
      };

      // optional primary image
      if (productData.images && productData.images.length) {
        productData.image = productData.images[0];
      } else if (fields.image) {
        // if admin provided image path string
        productData.image = /^\/uploads\//.test(fields.image)
          ? fields.image
          : productImagePathFilename(fields.image) || fields.image;
      }

      const prod = new Product(productData);
      await prod.save();

      // populate minimal fields for response
      const outRaw = await Product.findById(prod._id).lean();
      const out = normalizeProduct(outRaw);

      // notify admins / frontend via realtime channel (send normalized product)
      try {
        const realtime = getRealtime(req.app);
        if (realtime && typeof realtime.emitToAdmins === "function") {
          realtime.emitToAdmins("admin:product:changed", {
            action: "added",
            product: out,
          });
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .emit("admin:product:changed", { action: "added", product: out });
          // also emit to storefront clients product:created for immediate user visibility
          req.app.get("io").emit("product:created", out);
        }
      } catch (e) {
        console.warn("Realtime notify failed:", e && e.message);
      }

      return res.status(201).json(out);
    } catch (err) {
      console.error("POST /api/admin/products error:", err);
      return res.status(500).json({ error: "Server error" });
    }
  }
);

// PUT /api/admin/products/:id - update product (multipart, optional images[] and removeImages comma-separated)
router.put(
  "/:id",
  requireAuth,
  requireAdmin,
  upload.array("images", 8),
  async (req, res) => {
    try {
      if (!Product)
        return res.status(500).json({ error: "Product model missing" });

      const { id } = req.params;
      if (!mongoose.Types.ObjectId.isValid(id))
        return res.status(400).json({ error: "Invalid product id" });

      const fields = req.body || {};
      const files = req.files || [];
      const product = await Product.findById(id);
      if (!product) return res.status(404).json({ error: "Product not found" });

      // update primitive fields if present
      if (fields.name !== undefined) product.name = fields.name;
      if (fields.description !== undefined)
        product.description = fields.description;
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
          ? fields.highlights
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      }

      // handle new uploaded files -> append to product.images
      if (!Array.isArray(product.images)) product.images = [];
      const newImagePaths = files.map((f) =>
        productImagePathFilename(f.filename)
      );
      if (newImagePaths.length)
        product.images = [...newImagePaths, ...product.images];

      // handle removeImages field (comma separated of image paths or filenames)
      if (fields.removeImages) {
        const toRemove = String(fields.removeImages)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (toRemove.length) {
          // remove from product.images
          product.images = (product.images || []).filter(
            (u) => !toRemove.includes(u) && !toRemove.includes(path.basename(u))
          );
          // delete files from disk by basename
          const basenames = toRemove.map((t) => path.basename(t));
          const filesToUnlink = basenames.map((b) => path.join(UPLOAD_DIR, b));
          await removeFiles(filesToUnlink);
        }
      }

      // set primary image if provided or ensure first image exists
      if (fields.image) {
        product.image = fields.image.startsWith("/uploads/")
          ? fields.image
          : productImagePathFilename(fields.image);
      } else if (
        (!product.image || product.image === "") &&
        product.images &&
        product.images.length
      ) {
        product.image = product.images[0];
      }

      product.updatedAt = Date.now();
      await product.save();

      const outRaw = await Product.findById(product._id).lean();
      const out = normalizeProduct(outRaw);

      // realtime notify (send normalized product)
      try {
        const realtime = getRealtime(req.app);
        if (realtime && typeof realtime.emitToAdmins === "function") {
          realtime.emitToAdmins("admin:product:changed", {
            action: "updated",
            product: out,
          });
        } else if (req.app && req.app.get("io")) {
          req.app
            .get("io")
            .emit("admin:product:changed", { action: "updated", product: out });
          // also emit product:updated to storefront clients
          req.app.get("io").emit("product:updated", out);
        }
      } catch (e) {
        console.warn("Realtime notify failed:", e && e.message);
      }

      return res.json(out);
    } catch (err) {
      console.error("PUT /api/admin/products/:id error:", err);
      return res.status(500).json({ error: "Server error" });
    }
  }
);

// DELETE /api/admin/products/:id - delete product and associated images
router.delete("/:id", requireAuth, requireAdmin, async (req, res) => {
  try {
    if (!Product)
      return res.status(500).json({ error: "Product model missing" });

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id))
      return res.status(400).json({ error: "Invalid product id" });

    const product = await Product.findById(id);
    if (!product) return res.status(404).json({ error: "Product not found" });

    // collect image basenames to delete
    const imagesToDelete = (product.images || [])
      .map((u) => path.basename(u))
      .filter(Boolean);
    if (product.image && typeof product.image === "string")
      imagesToDelete.push(path.basename(product.image));

    await product.remove();

    // delete files from disk
    const filesToUnlink = imagesToDelete.map((b) => path.join(UPLOAD_DIR, b));
    await removeFiles(filesToUnlink);

    // realtime notify
    try {
      const realtime = getRealtime(req.app);
      if (realtime && typeof realtime.emitToAdmins === "function") {
        realtime.emitToAdmins("admin:product:changed", {
          action: "removed",
          product: { _id: id },
        });
      } else if (req.app && req.app.get("io")) {
        req.app.get("io").emit("admin:product:changed", {
          action: "removed",
          product: { _id: id },
        });
        // also emit product:deleted to storefront
        req.app.get("io").emit("product:deleted", { _id: id });
      }
    } catch (e) {
      console.warn("Realtime notify failed:", e && e.message);
    }

    return res.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/admin/products/:id error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

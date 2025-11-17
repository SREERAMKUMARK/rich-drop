// server/scripts/migrate_images_normalize.js
// Usage:
//   DRY RUN (no writes):   node migrate_images_normalize.js --dry
//   APPLY CHANGES:         node migrate_images_normalize.js --apply
// Optional:
//   Limit processed docs:  node migrate_images_normalize.js --apply --limit=100
//
// Requires MONGO_URL (or MONGO_URI) in env or .env

const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

require("dotenv").config();

const MONGO = process.env.MONGO_URL || process.env.MONGO_URI || process.env.MONGO;
if (!MONGO) {
  console.error("Error: set MONGO_URL or MONGO_URI in environment");
  process.exit(1);
}

const argv = require("minimist")(process.argv.slice(2), {
  boolean: ["dry", "apply"],
  default: { dry: false, apply: false, limit: 0 },
});

const DRY = argv.dry || (!argv.apply && true); // default to dry-run unless --apply passed
const APPLY = argv.apply;
const LIMIT = parseInt(argv.limit || 0, 10) || 0;

function normalizeSingleImage(s) {
  if (!s) return s;
  const str = String(s).trim();
  // keep data URLs and remote absolute URLs unchanged
  if (/^data:/i.test(str)) return str;
  if (/^https?:\/\//i.test(str)) return str;
  // remove leading slashes
  const noLead = str.replace(/^\/+/, "");
  // if already starts with uploads/ -> return with leading slash
  if (noLead.toLowerCase().startsWith("uploads/")) return `/${noLead}`;
  // if contains path separators (folder/abc.jpg) keep leading slash
  if (noLead.includes("/")) return `/${noLead}`;
  // bare filename -> /uploads/filename
  return `/uploads/${noLead}`;
}

async function run() {
  console.log("Connecting to MongoDB:", MONGO);
  await mongoose.connect(MONGO, { useNewUrlParser: true, useUnifiedTopology: true });
  console.log("Connected.");

  // Attempt to require Product model in common locations
  const candidates = [
    path.join(__dirname, "..", "models", "Product"),
    path.join(__dirname, "..", "models", "Product.js"),
    path.join(__dirname, "..", "models", "product"),
    path.join(__dirname, "..", "models", "product.js"),
  ];

  let Product = null;
  for (const c of candidates) {
    try {
      if (fs.existsSync(c + ".js") || fs.existsSync(c)) {
        Product = require(c);
        console.log("Loaded Product model from:", c);
        break;
      }
    } catch (e) {
      // ignore
    }
  }
  if (!Product) {
    console.error("Could not find Product model in server/models. Aborting.");
    process.exit(1);
  }

  // Cursor over products to avoid memory blowup
  const query = Product.find().cursor();
  let updated = 0;
  let processed = 0;

  for (let doc = await query.next(); doc != null; doc = await query.next()) {
    processed++;
    if (LIMIT && processed > LIMIT) break;

    // Track if we changed anything
    let changed = false;

    // Normalize images array if present
    if (Array.isArray(doc.images)) {
      const newImgs = doc.images.map((img) => {
        try {
          return normalizeSingleImage(img);
        } catch (e) {
          return img;
        }
      });
      // compare
      if (JSON.stringify(newImgs) !== JSON.stringify(doc.images)) {
        changed = true;
        doc.images = newImgs;
      }
    }

    // Normalize single image field if present
    if (doc.image && typeof doc.image === "string") {
      const newImg = normalizeSingleImage(doc.image);
      if (newImg !== doc.image) {
        changed = true;
        doc.image = newImg;
      }
    }

    // You can add other fields to normalize here, e.g. thumbnail, gallery, etc.

    if (changed) {
      console.log(`[${DRY ? "DRY" : "APPLY"}] Will update product _id=${doc._id}`);
      console.log(" new images sample:", (doc.images || []).slice(0,3));
      if (APPLY) {
        try {
          await doc.save();
          updated++;
          console.log("  -> saved");
        } catch (err) {
          console.error("  -> save error:", err && err.message ? err.message : err);
        }
      }
    }

    if (processed % 200 === 0) {
      console.log(`Processed ${processed} documents... (updated ${updated})`);
    }
  }

  console.log("Done. Processed:", processed, "Updated:", updated);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => {
  console.error("Migration failed:", err && err.message ? err.message : err);
  process.exit(1);
});

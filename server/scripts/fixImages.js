// server/scripts/fixImages.js
const mongoose = require("mongoose");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const MONGO = process.env.MONGO_URL || process.env.MONGO_URI || process.env.MONGODB_URI;
if (!MONGO) {
  console.error("Set MONGO_URL / MONGO_URI / MONGODB_URI in env");
  process.exit(1);
}

async function run() {
  await mongoose.connect(MONGO, { useNewUrlParser: true, useUnifiedTopology: true });
  console.log("Connected to MongoDB");

  const Product = require(path.join(__dirname, "..", "models", "Product"));
  if (!Product) {
    console.error("Could not require Product model");
    process.exit(1);
  }

  const products = await Product.find({});
  console.log("Products to examine:", products.length);

  let updated = 0;
  for (const p of products) {
    let changed = false;
    const fixUrl = (u) => {
      if (!u) return u;
      const s = String(u).trim();

      // if absolute pointing to local dev host, convert to /uploads/filename
      const localhostMatch = s.match(/(?:https?:\/\/)?(?:localhost|127\.0\.0\.1)(?::\d+)?\/(?:uploads\/)?(.+)$/i);
      if (localhostMatch) {
        const filename = localhostMatch[1].split("/").pop();
        changed = true;
        return `/uploads/${filename}`;
      }

      // if starts with uploads/ => add leading slash
      if (/^uploads\//i.test(s)) {
        changed = true;
        return `/${s}`;
      }

      // if it is full absolute production URL that looks fine, leave unchanged
      // if it already starts with /uploads or /, leave as-is
      return s;
    };

    if (Array.isArray(p.images)) {
      const fixed = p.images.map(fixUrl);
      if (JSON.stringify(fixed) !== JSON.stringify(p.images)) {
        p.images = fixed;
      }
    }
    if (p.image && typeof p.image === "string") {
      const fixed = fixUrl(p.image);
      if (fixed !== p.image) p.image = fixed;
    }

    if (changed) {
      await p.save();
      updated++;
      console.log("Updated product:", p._id);
    }
  }

  console.log("Finished. Updated:", updated);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch((err) => { console.error(err); process.exit(1); });

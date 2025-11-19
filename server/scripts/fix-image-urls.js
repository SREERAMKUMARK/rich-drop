const mongoose = require("mongoose");
const Product = require("../models/Product"); // adjust if your path differs

const MONGO = process.env.MONGODB_URI || "your_connection_string";

async function run() {
  await mongoose.connect(MONGO);
  console.log("Connected");

  const products = await Product.find({});
  let count = 0;

  for (const p of products) {
    let changed = false;

    const fix = (url) => {
      if (!url) return url;

      // If stored as absolute localhost URL, convert to /uploads/...
      if (url.includes("localhost") || url.includes("127.0.0.1")) {
        const filename = url.split("/").pop();
        return `/uploads/${filename}`;
      }

      // If stored as "uploads/...", normalize
      if (url.startsWith("uploads/")) return `/${url}`;

      return url;
    };

    if (Array.isArray(p.images)) {
      const fixed = p.images.map(fix);
      if (JSON.stringify(fixed) !== JSON.stringify(p.images)) {
        p.images = fixed;
        changed = true;
      }
    }

    if (p.image) {
      const fixed = fix(p.image);
      if (fixed !== p.image) {
        p.image = fixed;
        changed = true;
      }
    }

    if (changed) {
      await p.save();
      count++;
    }
  }

  console.log("Updated products:", count);
  process.exit(0);
}

run().catch((e) => console.error(e));

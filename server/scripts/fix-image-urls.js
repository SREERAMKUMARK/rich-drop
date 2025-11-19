// scripts/fix-image-urls.js
require("dotenv").config({ path: "./server/.env" });
const mongoose = require("mongoose");
const path = require("path");

const MONGO = process.env.MONGO_URL || process.env.MONGO_URI;
if (!MONGO) {
  console.error("Set MONGO_URL env before running");
  process.exit(1);
}

// change these
const FROM = "http://localhost:10000";
const TO = process.env.IMAGE_FIX_TO || "https://richdrop.online";

async function main() {
  await mongoose.connect(MONGO, { useNewUrlParser: true, useUnifiedTopology: true });
  const Product = require(path.join(__dirname, "server", "models", "Product"));

  // find products where image contains FROM or images array contains FROM
  const docs = await Product.find({
    $or: [
      { image: { $regex: FROM } },
      { images: { $elemMatch: { $regex: FROM } } },
    ],
  }).lean();

  console.log("Found", docs.length, "product(s) to update");

  for (const doc of docs) {
    const update = {};
    if (doc.image && typeof doc.image === "string" && doc.image.includes(FROM)) {
      update.image = doc.image.replace(new RegExp(FROM, "g"), TO);
    }
    if (Array.isArray(doc.images)) {
      update.images = doc.images.map((u) => (typeof u === "string" ? u.replace(new RegExp(FROM, "g"), TO) : u));
    }
    if (Object.keys(update).length) {
      await Product.updateOne({ _id: doc._id }, { $set: update });
      console.log("Updated", doc._id.toString());
    }
  }

  console.log("Migration done");
  await mongoose.disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

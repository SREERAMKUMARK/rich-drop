/*
  Usage: node scripts/seedProducts.js
  Adds a few sample products to the Product collection.
*/

const mongoose = require("mongoose");
require("dotenv").config();
const Product = require("../models/Product");

const MONGO_URI = process.env.MONGO_URL || "mongodb://localhost:27017/customer";

const sample = [
  {
    name: "Sample Phone",
    slug: "sample-phone",
    sku: "PHN001",
    price: 9999,
    description: "A sample smartphone",
    image: "/uploads/sample1.jpg",
    stock: 10,
  },
  {
    name: "Sample Headphones",
    slug: "sample-headphones",
    sku: "HDP001",
    price: 1999,
    description: "Quality headphones",
    image: "/uploads/sample2.jpg",
    stock: 25,
  },
  {
    name: "Sample Mug",
    slug: "sample-mug",
    sku: "MUG001",
    price: 299,
    description: "A sample mug",
    image: "/uploads/sample3.jpg",
    stock: 100,
  },
];

async function main() {
  await mongoose.connect(MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });

  for (const p of sample) {
    const exists = await Product.findOne({ slug: p.slug });
    if (!exists) {
      await Product.create(p);
      console.log("Inserted", p.name);
    } else {
      console.log("Already exists:", p.name);
    }
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

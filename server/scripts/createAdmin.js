// server/scripts/createAdmin.js
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
require("dotenv").config();
const Customer = require("../models/Customer");

const MONGO_URI = process.env.MONGO_URL || "mongodb://localhost:27017/customer";

async function main() {
  await mongoose.connect(MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
  const email = "admin@admin.com";
  const existing = await Customer.findOne({ email });
  if (existing) {
    console.log("Admin exists:", email);
    process.exit(0);
  }
  const hashed = await bcrypt.hash("Admin@123", 10);
  const admin = new Customer({
    email,
    password: hashed,
    role: "admin",
    name: "Local Admin",
  });
  await admin.save();
  console.log("Created admin:", email, "password: Admin@123");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// server/scripts/create-admin.js
// usage: node server/scripts/create-admin.js "admin name" "admin@example.com" "password123"
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
require("dotenv").config();
const Customer = require("../models/Customer");

const MONGO =
  process.env.MONGO_URL ||
  process.env.MONGO_URI ||
  "mongodb://localhost:27017/customer";

async function run() {
  const [name, email, password] = process.argv.slice(2);
  if (!name || !email || !password) {
    console.error("Usage: node create-admin.js <name> <email> <password>");
    process.exit(1);
  }
  await mongoose.connect(MONGO, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
  try {
    const exists = await Customer.findOne({ email: email.toLowerCase() });
    if (exists) {
      exists.role = "admin";
      if (password) exists.password = await bcrypt.hash(password, 10);
      await exists.save();
      console.log("Updated existing user to admin:", exists.email);
    } else {
      const hashed = await bcrypt.hash(password, 10);
      const user = new Customer({
        name,
        email: email.toLowerCase(),
        password: hashed,
        role: "admin",
      });
      await user.save();
      console.log("Created new admin:", user.email);
    }
  } catch (err) {
    console.error(err);
  } finally {
    await mongoose.disconnect();
    process.exit();
  }
}
run();

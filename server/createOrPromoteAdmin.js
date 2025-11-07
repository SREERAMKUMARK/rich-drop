// scripts/createOrPromoteAdmin.js
// Usage:
//   node scripts/createOrPromoteAdmin.js email@example.com PlainTextPassword "Full Name"
// It will either create the user (hashed password) OR promote existing user to admin and update password if provided.

require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const path = require("path");

// adjust if your Customer model path differs
const Customer = require(path.join(__dirname, "..", "models", "Customer"));

const MONGO =
  process.env.MONGO_URL ||
  process.env.MONGO_URI ||
  "mongodb://localhost:27017/customer";

async function main() {
  const [, , email, password, ...nameParts] = process.argv;
  const name = nameParts.join(" ") || "Admin User";

  if (!email || !password) {
    console.error(
      'Usage: node scripts/createOrPromoteAdmin.js email@example.com PlainTextPassword "Full Name"'
    );
    process.exit(1);
  }

  await mongoose.connect(MONGO, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });

  try {
    const lowercaseEmail = email.toLowerCase();
    let user = await Customer.findOne({ email: lowercaseEmail });

    const hashed = await bcrypt.hash(password, 10);

    if (user) {
      console.log(
        "Found existing user:",
        user.email,
        "-> promoting to admin and updating password."
      );
      user.role = "admin";
      user.name = user.name || name;
      user.password = hashed;
      await user.save();
      console.log("User promoted and password set.");
    } else {
      console.log("Creating new admin user:", lowercaseEmail);
      user = new Customer({
        name,
        email: lowercaseEmail,
        password: hashed,
        role: "admin",
      });
      await user.save();
      console.log("Admin user created.");
    }

    console.log("Done. You can now login with:", lowercaseEmail);
    process.exit(0);
  } catch (err) {
    console.error("Error:", err);
    process.exit(2);
  } finally {
    // ensure connection closes
    try {
      await mongoose.disconnect();
    } catch {}
  }
}

main();

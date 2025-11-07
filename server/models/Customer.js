// server/models/Customer.js
const mongoose = require("mongoose");

const AddressSchema = new mongoose.Schema({
  label: { type: String, trim: true },
  line1: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true },
  state: { type: String, required: true, trim: true },
  pincode: { type: String, required: true, trim: true },
  phone: {
    type: String,
    required: true,
    trim: true,
    // keep the 10-digit rule if your app expects it; change if needed
    match: /^[0-9]{10}$/,
  },
});

const CustomerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^[0-9]{10}$/,
    },
    addresses: [AddressSchema],
    role: { type: String, default: "user" },
  },
  { timestamps: true }
);

// IMPORTANT: export with model name "Customer" so other schemas using
// ref: "Customer" (e.g. Order) can populate correctly.
const CustomerModel =
  mongoose.models.Customer || mongoose.model("Customer", CustomerSchema);

module.exports = CustomerModel;

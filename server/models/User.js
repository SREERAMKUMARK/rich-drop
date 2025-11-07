// server/models/User.js
const mongoose = require("mongoose");
const Schema = mongoose.Schema;

// Each cart item stored for that user
const CartItemSchema = new Schema({
  productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
  qty: { type: Number, default: 1 },
  price: { type: Number, default: 0 },
  addedAt: { type: Date, default: Date.now },
});

// User document schema
const UserSchema = new Schema(
  {
    name: { type: String, trim: true },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true },
    phone: {
      type: String,
      trim: true,
      match: /^[0-9]{10}$/,
    },
    role: { type: String, default: "user" },

    // These store what the user does (they stay even after logout)
    cart: { type: [CartItemSchema], default: [] },
    wishlist: [{ type: Schema.Types.ObjectId, ref: "Product", default: [] }],
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model("User", UserSchema);

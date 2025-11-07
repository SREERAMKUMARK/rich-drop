// server/models/Cart.js
const mongoose = require("mongoose");

const cartSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true,
    index: true,
    // removed unique: true for safety
  },
  items: [
    {
      productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true,
      },
      quantity: { type: Number, default: 1, min: 1 },
    },
  ],
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.models.Cart || mongoose.model("Cart", cartSchema);

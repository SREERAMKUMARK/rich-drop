// server/models/Payment.js
const mongoose = require("mongoose");
const { Schema } = mongoose;

const PaymentSchema = new Schema({
  orderId: {
    type: Schema.Types.ObjectId,
    ref: "Order",
    required: true,
    index: true,
  },
  userId: {
    type: Schema.Types.ObjectId,
    ref: "Customer",
    index: true,
  },
  amount: { type: Number, required: true },
  method: { type: String, default: "upi" },
  screenshotUrl: { type: String },
  status: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
  adminNote: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

PaymentSchema.pre("save", function (next) {
  this.updatedAt = new Date();
  next();
});

module.exports = mongoose.model("Payment", PaymentSchema);

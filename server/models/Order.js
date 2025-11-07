// server/models/Order.js
const mongoose = require("mongoose");
const Schema = mongoose.Schema;

/**
 * OrderItemSchema: small embedded item representation
 * adapt fields to match client payload (qty vs quantity, price vs unitPrice etc.)
 */
const OrderItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: false },
    name: { type: String, default: "" },
    qty: { type: Number, default: 1 },
    price: { type: Number, default: 0 },
  },
  { _id: false }
);

/**
 * OrderSchema
 * - add `shipping` & `shippingDraft` (Mixed) so shipping drafts get persisted
 * - ensure `user` ref points to the "Customer" model
 */
const OrderSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "Customer", required: false },
    userEmail: { type: String },
    items: { type: [OrderItemSchema], default: [] },
    total: { type: Number, default: 0 },
    status: { type: String, default: "processing" }, // processing, shipped, cancelled, delivered
    courier: { type: String, default: "" },
    tracking: { type: String, default: "" },
    meta: { type: Schema.Types.Mixed, default: {} }, // any extra data

    // Shipping fields: persisted so admin can load them after refresh
    // use Mixed so you can accommodate any shape from client
    shipping: { type: Schema.Types.Mixed, default: null },
    // shippingDraft keeps the last draft pushed from client (useful for admin UI)
    shippingDraft: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

// convenience method to compute total
OrderSchema.methods.computeTotal = function () {
  const sum = (this.items || []).reduce(
    (acc, it) => acc + (Number(it.qty) || 0) * (Number(it.price) || 0),
    0
  );
  this.total = sum;
  return sum;
};

// export model under name "Order"
module.exports = mongoose.models.Order || mongoose.model("Order", OrderSchema);

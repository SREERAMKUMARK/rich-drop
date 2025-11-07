// server/models/Review.js
const mongoose = require("mongoose");

const ReviewSchema = new mongoose.Schema(
  {
    productId: {
      type: String,
      required: true,
      index: true, // 🔍 helps queries like find({ productId })
    },
    username: {
      type: String,
      required: true,
      trim: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true, // adds createdAt + updatedAt
    versionKey: false, // removes __v field
    collection: "reviews", // ensures consistent collection name
  }
);

module.exports = mongoose.model("Review", ReviewSchema);

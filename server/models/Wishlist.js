const mongoose = require('mongoose');

const WishlistSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'customer', required: true, unique: true },
  products: [String]
}, { timestamps: true });

module.exports = mongoose.model('wishlist', WishlistSchema);

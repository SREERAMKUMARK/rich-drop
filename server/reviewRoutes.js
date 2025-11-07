const express = require("express");
const Review = require("../models/Review");
const router = express.Router();

// Add new review
router.post("/:productId", async (req, res) => {
  try {
    const { username, rating, comment } = req.body;
    const review = await Review.create({
      productId: req.params.productId,
      username,
      rating,
      comment,
    });
    res.json(review);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all reviews for a product
router.get("/:productId", async (req, res) => {
  try {
    const reviews = await Review.find({ productId: req.params.productId }).sort(
      { createdAt: -1 }
    );
    res.json(reviews);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get rating summary
router.get("/:productId/summary", async (req, res) => {
  try {
    const reviews = await Review.find({ productId: req.params.productId });
    if (reviews.length === 0) return res.json({ avgRating: 0, count: 0 });

    const avgRating =
      reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
    res.json({ avgRating: avgRating.toFixed(1), count: reviews.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

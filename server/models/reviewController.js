const Review = require("../models/Review");

exports.addReview = async (req, res) => {
  try {
    const { productId } = req.params;
    const { username, rating, comment } = req.body;

    console.log("POST /products/:productId/reviews", {
      productId,
      body: req.body,
    });

    if (!username || !comment || !rating) {
      return res
        .status(400)
        .json({ error: "username, rating, comment required" });
    }

    const review = await Review.create({
      productId: String(productId),
      username: String(username).trim(),
      rating: Number(rating),
      comment: String(comment).trim(),
    });

    console.log("✔ Saved review:", review._id);
    res.status(201).json(review);
  } catch (err) {
    console.error("✖ addReview error:", err);
    res.status(500).json({ error: err.message });
  }
};

exports.getReviews = async (req, res) => {
  try {
    const { productId } = req.params;
    console.log("GET /products/:productId/reviews", { productId });

    const reviews = await Review.find({ productId: String(productId) }).sort({
      createdAt: -1,
    });

    res.json(reviews);
  } catch (err) {
    console.error("✖ getReviews error:", err);
    res.status(500).json({ error: err.message });
  }
};

exports.getReviewSummary = async (req, res) => {
  try {
    const { productId } = req.params;
    console.log("GET /products/:productId/reviews/summary", { productId });

    const docs = await Review.find({ productId: String(productId) });
    if (docs.length === 0) return res.json({ avgRating: 0, count: 0 });

    const avg = docs.reduce((a, r) => a + r.rating, 0) / docs.length;
    return res.json({ avgRating: avg.toFixed(1), count: docs.length });
  } catch (err) {
    console.error("✖ getReviewSummary error:", err);
    res.status(500).json({ error: err.message });
  }
};

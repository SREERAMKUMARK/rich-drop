// server/routes/reviewRoutes.js
const express = require("express");
const router = express.Router();
const { requireAuth } = require("../middleware/auth");
const { Types } = require("mongoose");

let Review = null;
try {
  Review = require("../models/Review");
} catch (err) {
  console.warn(
    "Review model not found; review routes will respond with an explanatory error until Review model is added."
  );
}

// POST /reviews/:productId
router.post("/:productId", requireAuth, async (req, res) => {
  try {
    const { productId } = req.params;
    if (!Types.ObjectId.isValid(productId))
      return res.status(400).json({ error: "Invalid productId" });

    if (!Review)
      return res
        .status(500)
        .json({ error: "Review model not installed (placeholder route)" });

    const data = {
      product: productId,
      user: (req.user && req.user._id) || null,
      rating: Number(req.body.rating) || 0,
      text: req.body.text || "",
    };

    const r = await Review.create(data);
    return res.status(201).json({ ok: true, review: r });
  } catch (err) {
    console.error("POST /reviews/:productId", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reviews/:productId
router.get("/:productId", async (req, res) => {
  try {
    const { productId } = req.params;
    if (!Types.ObjectId.isValid(productId))
      return res.status(400).json({ error: "Invalid productId" });

    if (!Review)
      return res
        .status(500)
        .json({ error: "Review model not installed (placeholder route)" });

    const list = await Review.find({ product: productId }).sort({
      createdAt: -1,
    });
    return res.json(list);
  } catch (err) {
    console.error("GET /reviews/:productId", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// GET /reviews/:productId/summary
router.get("/:productId/summary", async (req, res) => {
  try {
    const { productId } = req.params;
    if (!Types.ObjectId.isValid(productId))
      return res.status(400).json({ error: "Invalid productId" });

    if (!Review)
      return res
        .status(500)
        .json({ error: "Review model not installed (placeholder route)" });

    const agg = await Review.aggregate([
      { $match: { product: Types.ObjectId(productId) } },
      {
        $group: {
          _id: null,
          avgRating: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
    ]);

    return res.json(agg[0] || { avgRating: 0, count: 0 });
  } catch (err) {
    console.error("GET /reviews/:productId/summary", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;

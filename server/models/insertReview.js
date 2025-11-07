// server/scripts/insertReview.js
const mongoose = require("mongoose");
const Review = require("../models/Review");

(async () => {
  try {
    await mongoose.connect("mongodb://localhost:27017/customer", {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    const doc = await Review.create({
      productId: "1",
      username: "script-user",
      rating: 4,
      comment: "Inserted with script",
    });

    console.log("Inserted:", doc._id);
    process.exit(0);
  } catch (e) {
    console.error("Insert failed:", e);
    process.exit(1);
  }
})();

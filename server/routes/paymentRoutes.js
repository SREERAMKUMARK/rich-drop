const express = require("express");
const router = express.Router();
const Payment = require("../models/Payment");
const Order = require("../models/Order");

router.post("/:orderId/verify", async (req, res) => {
  try {
    const { orderId } = req.params;
    const { status } = req.body;

    const payment = await Payment.findOne({ orderId });
    if (!payment) return res.status(404).json({ error: "Payment not found" });

    payment.status = status;
    await payment.save();

    const order = await Order.findById(orderId);
    const io = req.app.get("io");

    io.to("admins").emit("admin:payment:changed", { payment });
    if (order?.userId) {
      io.to(`user_${order.userId}`).emit("payment:updated", payment);
    }

    res.json({ ok: true, payment });
  } catch (err) {
    console.error("Payment verify error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

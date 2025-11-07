// server/routes/paymentVerify.js
const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const adminOnly = require("../middleware/adminOnly");

function safeRequire(modelName) {
  try {
    const p = path.join(__dirname, "..", "models", modelName);
    if (fs.existsSync(p + ".js") || fs.existsSync(p)) return require(p);
  } catch (e) {
    console.warn("safeRequire failed for", modelName, e && e.message);
  }
  return null;
}

const Payment = safeRequire("Payment");
const Order = safeRequire("Order");

function makeRealtime(req) {
  try {
    return require("../utils/realtime")(req.app);
  } catch (e) {
    return null;
  }
}

// Only admins can verify via this route now.
router.post("/:orderId/verify", adminOnly, async (req, res) => {
  try {
    if (!Payment)
      return res.status(500).json({ error: "Payment model missing" });
    if (!Order) return res.status(500).json({ error: "Order model missing" });

    const { orderId } = req.params;
    const { status } = req.body;

    const payment = await Payment.findOne({ orderId });
    if (!payment) return res.status(404).json({ error: "Payment not found" });

    if (status && ["pending", "approved", "rejected"].includes(status)) {
      payment.status = status;
    }
    payment.updatedAt = new Date();
    await payment.save();

    const order = await Order.findById(orderId).lean();

    const realtime = makeRealtime(req);
    if (realtime) {
      realtime.emitToAdmins("admin:payment:changed", { payment });
      if (order && order.user) {
        realtime.emitToUser(String(order.user), "payment:updated", payment);
      }
    }

    return res.json({ ok: true, payment });
  } catch (err) {
    console.error("Payment verify error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

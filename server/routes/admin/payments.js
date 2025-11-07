// server/routes/admin/payments.js
const express = require("express");
const router = express.Router();
const Payment = require("../../models/Payment");
const Order = require("../../models/Order");
const adminOnly = require("../../middleware/adminOnly");

// GET /api/admin/payments
router.get("/", adminOnly, async (req, res) => {
  try {
    const payments = await Payment.find({})
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    const enriched = await Promise.all(
      payments.map(async (p) => {
        let userEmail = p.userEmail || null;
        try {
          if (!userEmail && p.userId) {
            const Customer = require("../../models/Customer");
            const u = await Customer.findById(p.userId).lean();
            if (u) userEmail = u.email || u.username || null;
          }
        } catch (e) {}
        return {
          ...p,
          userEmail,
          screenshot: p.screenshotUrl || null,
        };
      })
    );

    res.json(enriched);
  } catch (err) {
    console.error("GET /api/admin/payments error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// POST /api/admin/payments/:paymentId/status
router.post("/:paymentId/status", adminOnly, async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { status, adminNote } = req.body;

    if (!["pending", "approved", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) return res.status(404).json({ error: "Payment not found" });

    // Only allow real change: admin explicitly sets status
    payment.status = status;
    if (adminNote) payment.adminNote = adminNote;
    payment.updatedAt = new Date();
    await payment.save();

    // If approved, mark order as paymentVerified: true and change status
    if (status === "approved") {
      try {
        await Order.findByIdAndUpdate(payment.orderId, {
          $set: { paymentVerified: true, status: "Payment Verified" },
        });
      } catch (e) {
        // ignore order update failure but log
        console.warn(
          "Failed to update order on payment approval",
          e && e.message
        );
      }
    }

    // Emit to admins and user as plain objects
    const io = req.app.get("io");
    const plain = payment.toObject ? payment.toObject() : payment;
    if (io) {
      io.to("admins").emit("admin:payment:changed", { payment: plain });
      if (payment.userId)
        io.to(`user_${payment.userId}`).emit("payment:updated", plain);
    }

    res.json({ ok: true, payment: plain });
  } catch (err) {
    console.error("Admin payment status error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;

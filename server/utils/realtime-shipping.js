// server/utils/realtime-shipping.js
// Attach shipping draft handling to a socket.io `io` instance.
// Usage: const attachShippingRealtime = require('./utils/realtime-shipping');
//        attachShippingRealtime(io);

module.exports = function attachShippingRealtime(io) {
  if (!io || typeof io.on !== "function") {
    console.warn("realtime-shipping: invalid io passed");
    return;
  }

  // helper to persist shipping draft to Order (non-blocking)
  async function persistShippingDraft(orderId, safeDraft) {
    try {
      // adapt path if your models folder is located differently
      const Order = require("../models/Order");
      if (!Order) return;

      const filter = {
        $or: [
          { _id: orderId },
          { orderId: orderId },
          { id: orderId },
          { "meta.orderId": orderId },
          { "payment.orderId": orderId },
        ],
      };

      // We'll set both shippingDraft and shipping to make it easy for admin UI.
      // Do not upsert here; only update existing orders.
      const update = {
        $set: {
          shippingDraft: safeDraft,
          shipping: { ...(safeDraft || {}) },
          updatedAt: new Date(),
        },
      };

      await Order.findOneAndUpdate(filter, update).exec();
    } catch (err) {
      // non-fatal: log and continue
      console.warn("persistShippingDraft error:", err && err.message);
    }
  }

  io.on("connection", (socket) => {
    try {
      // allow admin join, order room etc.
      socket.on("join:admins", () => {
        try {
          socket.join("admins");
        } catch (e) {}
      });

      socket.on("join:order", (orderId) => {
        try {
          if (!orderId) return;
          socket.join(`order_${String(orderId)}`);
        } catch (e) {}
      });

      // shipping:draft handler - receive from client, forward to admins, optionally persist
      socket.on("shipping:draft", async (payload) => {
        try {
          if (!payload || typeof payload !== "object") return;
          const { orderId, draft } = payload;
          // Only forward drafts that are tied to an orderId to avoid leaking pre-order drafts
          if (!orderId || !draft || typeof draft !== "object") return;

          // Whitelist / sanitize fields
          const safeDraft = {
            fullName: draft.fullName
              ? String(draft.fullName).slice(0, 200)
              : null,
            phone: draft.phone ? String(draft.phone).slice(0, 60) : null,
            addressLine1: draft.addressLine1
              ? String(draft.addressLine1).slice(0, 500)
              : null,
            addressLine2: draft.addressLine2
              ? String(draft.addressLine2).slice(0, 500)
              : null,
            city: draft.city ? String(draft.city).slice(0, 200) : null,
            state: draft.state ? String(draft.state).slice(0, 200) : null,
            pincode: draft.pincode ? String(draft.pincode).slice(0, 50) : null,
            email: draft.email ? String(draft.email).slice(0, 200) : null,
            timestamp: draft.timestamp || Date.now(),
          };

          // Emit to admins room
          try {
            io.to("admins").emit("shipping:draft", {
              orderId,
              draft: safeDraft,
            });
          } catch (e) {
            console.warn(
              "realtime-shipping: emit to admins failed",
              e && e.message
            );
          }

          // Also emit to the specific order room (if any listeners are joined)
          try {
            io.to(`order_${String(orderId)}`).emit("shipping:draft", {
              orderId,
              draft: safeDraft,
            });
          } catch (e) {}

          // Persist the draft to the Order doc (best-effort, non-blocking)
          persistShippingDraft(orderId, safeDraft).catch(() => {});
        } catch (err) {
          console.warn(
            "realtime-shipping shipping:draft handler error",
            err && err.message
          );
        }
      });
    } catch (err) {
      console.warn(
        "realtime-shipping connection setup error",
        err && err.message
      );
    }
  });

  return io;
};

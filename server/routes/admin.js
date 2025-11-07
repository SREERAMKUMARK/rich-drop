// server/routes/admin.js
const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const Product = require("../models/Product"); // optional: if you have product model
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";

// Helper to get token from cookie or header
function extractToken(req) {
  const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
  const authHeader = req.header("Authorization");
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  return cookieToken || headerToken || null;
}

// adminOnly middleware
async function adminOnly(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });
    const payload = jwt.verify(token, JWT_SECRET);
    // If you use Customer model and store role there, fetch user role:
    const user = await Customer.findById(payload.id).lean();
    if (!user) return res.status(401).json({ error: "Not authenticated" });
    if (user.role !== "admin") {
      return res.status(403).json({ error: "Admin access required" });
    }
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// GET /api/admin/metrics
router.get("/metrics", adminOnly, async (req, res) => {
  try {
    // KPIs
    const totalOrders = await Order.countDocuments();
    const totalCustomers = await Customer.countDocuments();
    const revenueAgg = await Order.aggregate([
      { $group: { _id: null, totalRevenue: { $sum: "$total" } } },
    ]);
    const totalRevenue = revenueAgg.length ? revenueAgg[0].totalRevenue : 0;

    // Revenue series by month (last 6 months)
    const sixMonths = new Date();
    sixMonths.setMonth(sixMonths.getMonth() - 5);
    const revenueSeries = await Order.aggregate([
      {
        $match: {
          createdAt: { $gte: new Date(sixMonths.setHours(0, 0, 0, 0)) },
        },
      },
      {
        $group: {
          _id: {
            month: { $month: "$createdAt" },
            year: { $year: "$createdAt" },
          },
          total: { $sum: "$total" },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    // convert revenueSeries to friendly array by month name
    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const revenueByMonth = revenueSeries.map((r) => {
      return {
        name: monthNames[r._id.month - 1] + " " + String(r._id.year).slice(-2),
        total: r.total,
      };
    });

    // top products (by quantity) — fallback if no Product model: use items in orders
    let topProducts = [];
    try {
      // If you have a products collection, use it; otherwise aggregate from orders
      const prodAgg = await Order.aggregate([
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.name",
            qty: { $sum: "$items.quantity" },
            revenue: {
              $sum: { $multiply: ["$items.price", "$items.quantity"] },
            },
          },
        },
        { $sort: { qty: -1 } },
        { $limit: 10 },
      ]);
      topProducts = prodAgg.map((p, i) => ({
        id: i,
        name: p._id,
        qty: p.qty,
        amount: p.revenue,
      }));
    } catch (err) {
      topProducts = [];
    }

    // Sales by location (aggregate shippingAddress.city)
    const locAgg = await Order.aggregate([
      { $match: { "shippingAddress.city": { $exists: true, $ne: "" } } },
      {
        $group: {
          _id: "$shippingAddress.city",
          total: { $sum: "$total" },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 6 },
    ]);
    const salesByLocation = locAgg.map((l) => ({
      city: l._id,
      value: l.total,
    }));

    return res.json({
      metrics: {
        totalOrders,
        totalCustomers,
        totalRevenue,
      },
      revenueByMonth,
      topProducts,
      salesByLocation,
    });
  } catch (err) {
    console.error("admin metrics error", err);
    return res.status(500).json({ error: "Failed to gather metrics" });
  }
});

// optionally expose top-products endpoint (paginated)
router.get("/top-products", adminOnly, async (req, res) => {
  const limit = Math.min(50, Number(req.query.limit) || 10);
  try {
    const agg = await Order.aggregate([
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.name",
          qty: { $sum: "$items.quantity" },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
      { $sort: { qty: -1 } },
      { $limit: limit },
    ]);
    res.json(
      agg.map((x, i) => ({ id: i, name: x._id, qty: x.qty, amount: x.revenue }))
    );
  } catch (err) {
    console.error("top-products error", err);
    res.status(500).json({ error: "Failed to fetch top products" });
  }
});

module.exports = router;

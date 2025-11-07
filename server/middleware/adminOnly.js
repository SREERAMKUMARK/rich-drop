// server/middleware/adminOnly.js
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer");
const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";

module.exports = async function adminOnly(req, res, next) {
  try {
    const hdr = req.headers.authorization || req.headers.Authorization;
    const token = hdr
      ? String(hdr).split(" ")[1]
      : req.cookies && req.cookies.token;
    if (!token) return res.status(401).json({ error: "Not authenticated" });

    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload || !payload.id)
      return res.status(401).json({ error: "Invalid token" });

    const user = await Customer.findById(payload.id).select("-password");
    if (!user) return res.status(401).json({ error: "User not found" });
    if (user.role !== "admin")
      return res.status(403).json({ error: "Admin access required" });

    req.user = user;
    next();
  } catch (err) {
    console.error("adminOnly error", err && err.message);
    return res.status(401).json({ error: "Invalid token" });
  }
};

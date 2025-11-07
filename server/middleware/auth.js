// server/middleware/auth.js
const jwt = require("jsonwebtoken");
const Customer = require("../models/Customer"); // adjust if your user model file name differs
const JWT_SECRET = process.env.JWT_SECRET || "dev_secret";

// optionalAuth sets req.user if a valid token exists; otherwise req.user = null
async function optionalAuth(req, res, next) {
  try {
    const hdr = req.headers.authorization || req.headers.Authorization;
    const token = hdr
      ? String(hdr).split(" ")[1]
      : req.cookies && req.cookies.token;
    if (!token) {
      req.user = null;
      return next();
    }

    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload || !payload.id) {
      req.user = null;
      return next();
    }

    const user = await Customer.findById(payload.id).select("-password");
    req.user = user || null;
    return next();
  } catch (err) {
    // invalid token -> treat as unauthenticated
    req.user = null;
    return next();
  }
}

// requireAuth ensures req.user exists; if optionalAuth wasn't used globally, it calls it
async function requireAuth(req, res, next) {
  if (typeof req.user === "undefined") {
    await optionalAuth(req, res, () => {});
  }
  if (!req.user)
    return res.status(401).json({ error: "Authentication required" });
  return next();
}

module.exports = { optionalAuth, requireAuth };

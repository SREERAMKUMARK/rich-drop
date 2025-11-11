// server/routes/auth.js
const express = require("express");
const router = express.Router();
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const rateLimit = require("express-rate-limit");
const path = require("path");
const fs = require("fs");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const JWT_EXPIRES = process.env.JWT_EXPIRES || "3h";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";
const ADMIN_PROMOTE_SECRET = process.env.ADMIN_PROMOTE_SECRET || null;

// Safe require for Customer model — don't crash if model missing
let Customer = null;
try {
  const candidate = path.join(__dirname, "..", "models", "Customer");
  if (fs.existsSync(candidate + ".js") || fs.existsSync(candidate)) {
    Customer = require(candidate);
    console.log("Auth: Customer model loaded.");
  } else {
    console.warn("Auth: Customer model not found at server/models/Customer.js");
  }
} catch (err) {
  console.warn("Auth: failed to require Customer model:", err.message || err);
  Customer = null;
}

// Login rate limiter
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { error: "Too many login attempts, try again later." },
});

// Helper: sign JWT
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES });
}

// Helper: read token from cookie or Authorization header
function extractToken(req) {
  const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
  const authHeader = req.header("Authorization");
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  return cookieToken || headerToken || null;
}

// Middleware: require authenticated user
async function authMiddleware(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: "Not authenticated" });
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Middleware: require admin role (assumes authMiddleware already ran)
function requireAdmin(req, res, next) {
  const user = req.user;
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  if (user.role && user.role === "admin") return next();
  return res.status(403).json({ error: "Admin privileges required" });
}

// --------------------
// POST /api/auth/login
// --------------------
router.post("/login", loginLimiter, async (req, res) => {
  try {
    if (!Customer) {
      console.error("Login attempted but Customer model is missing.");
      return res
        .status(500)
        .json({ error: "Server not configured (Customer model missing)" });
    }

    const { email, password } = req.body || {};
    if (!email || !password)
      return res.status(400).json({ error: "Email and password required" });

    const user = await Customer.findOne({ email: email.toLowerCase() });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: "Invalid credentials" });

    const payload = {
      id: user._id.toString(),
      role: user.role || "user",
      email: user.email,
      name: user.name,
    };
    const token = signToken(payload);

    // Set httpOnly cookie
    // IMPORTANT: For cross-site cookie usage (frontend on Vercel, backend on Render),
    // SameSite must be "none" and Secure must be true in production.
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "none",
      maxAge: (() => {
        try {
          if (typeof JWT_EXPIRES === "string") {
            if (JWT_EXPIRES.endsWith("h")) {
              const hrs = Number(JWT_EXPIRES.slice(0, -1));
              if (!Number.isNaN(hrs)) return hrs * 60 * 60 * 1000;
            }
            if (JWT_EXPIRES.endsWith("d")) {
              const d = Number(JWT_EXPIRES.slice(0, -1));
              if (!Number.isNaN(d)) return d * 24 * 60 * 60 * 1000;
            }
          }
        } catch (e) {}
        return 3 * 60 * 60 * 1000;
      })(),
    });

    // Optionally return user state (if you store cart/wishlist on Customer model)
    const userResponse = (() => {
      try {
        const u = user.toObject ? user.toObject() : user;
        if (u.password) delete u.password;
        return u;
      } catch (e) {
        return {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
      }
    })();

    return res.json({
      ok: true,
      user: userResponse,
      token,
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// --------------------
// POST /api/auth/register
// --------------------
router.post("/register", async (req, res) => {
  try {
    if (!Customer) {
      console.error("Register attempted but Customer model is missing.");
      return res
        .status(500)
        .json({ error: "Server not configured (Customer model missing)" });
    }

    // accept phone and confirmPassword
    const { name, email, password, confirmPassword, phone } = req.body || {};

    // basic validation
    if (!name || !email || !password || !confirmPassword || !phone) {
      return res.status(400).json({
        error: "Name, email, phone, password and confirmPassword required",
      });
    }

    if (password !== confirmPassword) {
      return res
        .status(400)
        .json({ error: "Password and confirmPassword do not match" });
    }

    if (typeof password !== "string" || password.length < 6) {
      return res
        .status(400)
        .json({ error: "Password too short (min 6 characters)" });
    }

    // simple phone validation: 10 digits (adjust as per your locale)
    const phoneNorm = String(phone).replace(/\D/g, "");
    const phoneIsValid = /^[0-9]{10}$/.test(phoneNorm);
    if (!phoneIsValid) {
      return res
        .status(400)
        .json({ error: "Phone number must be 10 digits (numbers only)" });
    }

    const exists = await Customer.findOne({ email: email.toLowerCase() });
    if (exists)
      return res.status(400).json({ error: "Email already registered" });

    // Hash password and save user
    const hashed = await bcrypt.hash(password, 10);
    const user = new Customer({
      name,
      email: email.toLowerCase(),
      password: hashed,
      phone: phoneNorm,
      role: "user",
    });
    await user.save();

    const payload = {
      id: user._id.toString(),
      role: user.role || "user",
      email: user.email,
      name: user.name,
    };
    const token = signToken(payload);

    // Cookie for new registered user
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "none",
      maxAge: 3 * 60 * 60 * 1000,
    });

    const uresp = user.toObject ? user.toObject() : user;
    if (uresp.password) delete uresp.password;

    return res.status(201).json({
      ok: true,
      user: uresp,
      token,
    });
  } catch (err) {
    console.error("Register error:", err);
    // handle common duplicate key error for unique email more clearly
    if (err && err.code === 11000) {
      return res.status(400).json({ error: "Email already registered" });
    }
    return res.status(500).json({ error: "Internal server error" });
  }
});

// --------------------
// POST /api/auth/promote
// --------------------
router.post("/promote", async (req, res) => {
  try {
    if (!Customer) {
      console.error("Promote attempted but Customer model is missing.");
      return res
        .status(500)
        .json({ error: "Server not configured (Customer model missing)" });
    }

    const targetEmail = ((req.body && req.body.email) || "").toLowerCase();
    if (!targetEmail)
      return res.status(400).json({ error: "Target email required" });

    // Option A: check JWT and ensure caller is admin
    try {
      const token = extractToken(req);
      if (token) {
        const payload = jwt.verify(token, JWT_SECRET);
        if (payload && payload.role === "admin") {
          const user = await Customer.findOne({ email: targetEmail });
          if (!user) return res.status(404).json({ error: "User not found" });
          user.role = "admin";
          await user.save();
          return res.json({
            ok: true,
            message: `${targetEmail} promoted to admin`,
          });
        }
      }
    } catch (err) {
      // if JWT invalid, we fall through to secret fallback
    }

    // Option B: secret header fallback
    const providedSecret = req.header("x-admin-secret");
    if (
      ADMIN_PROMOTE_SECRET &&
      providedSecret &&
      providedSecret === ADMIN_PROMOTE_SECRET
    ) {
      const user = await Customer.findOne({ email: targetEmail });
      if (!user) return res.status(404).json({ error: "User not found" });
      user.role = "admin";
      await user.save();
      return res.json({
        ok: true,
        message: `${targetEmail} promoted to admin (via secret)`,
      });
    }

    return res.status(403).json({ error: "Not authorized to promote users" });
  } catch (err) {
    console.error("promote error:", err);
    return res.status(500).json({ error: "Failed to promote user" });
  }
});

// --------------------
// POST /api/auth/logout
// --------------------
router.post("/logout", (req, res) => {
  try {
    // Clear cookie for cross-site contexts as well
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: "none",
      secure: process.env.NODE_ENV === "production",
    });
  } catch (err) {
    // ignore
  }
  return res.json({ ok: true });
});

// --------------------
// GET /api/auth/me
// --------------------
router.get("/me", async (req, res) => {
  try {
    const token = extractToken(req);
    if (!token)
      return res.status(401).json({ error: "Not authenticated (no token)" });

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    if (Customer && typeof Customer.findById === "function") {
      try {
        const user = await Customer.findById(payload.id).lean();
        if (user) {
          if (user.password) delete user.password;
          return res.json(user);
        }
      } catch (err) {
        console.warn(
          "GET /api/auth/me: failed to fetch user from DB:",
          err.message || err
        );
      }
    }

    return res.json(payload);
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// --------------------
// PUT /api/auth/profile
// --------------------
router.put("/profile", authMiddleware, async (req, res) => {
  try {
    if (!Customer)
      return res.status(500).json({ error: "Customer model missing" });

    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: "Not authenticated" });

    const { name, phone } = req.body || {};
    const update = {};
    if (typeof name === "string") update.name = name;
    if (typeof phone === "string") update.phone = phone;

    if (Object.keys(update).length === 0)
      return res.status(400).json({ error: "Nothing to update" });

    const updated = await Customer.findByIdAndUpdate(
      userId,
      { $set: update },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ error: "User not found" });
    if (updated.password) delete updated.password;
    return res.json({ ok: true, user: updated });
  } catch (err) {
    console.error("Update profile error:", err);
    return res.status(500).json({ error: "Failed to update profile" });
  }
});

// --------------------
// POST /api/auth/change-password
// --------------------
router.post("/change-password", authMiddleware, async (req, res) => {
  try {
    if (!Customer)
      return res.status(500).json({ error: "Customer model missing" });
    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ error: "Not authenticated" });

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword)
      return res
        .status(400)
        .json({ error: "Current and new password required" });
    if (newPassword.length < 6)
      return res
        .status(400)
        .json({ error: "New password too short (min 6 chars)" });

    const user = await Customer.findById(userId);
    if (!user) return res.status(404).json({ error: "User not found" });

    const match = await bcrypt.compare(currentPassword, user.password);
    if (!match)
      return res.status(401).json({ error: "Current password incorrect" });

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    return res.json({ ok: true, message: "Password changed" });
  } catch (err) {
    console.error("Change password error:", err);
    return res.status(500).json({ error: "Failed to change password" });
  }
});

module.exports = router;

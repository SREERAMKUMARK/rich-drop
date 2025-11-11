// server/index.js
// Full server bootstrap with socket.io and realtime shipping:draft forwarding
// Includes model preloads to avoid MissingSchemaError when calling populate()

const fs = require("fs");
const path = require("path");
const express = require("express");
const http = require("http");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const cookie = require("cookie");
require("dotenv").config();

const app = express();

// Trust proxy headers (required when running behind Render / other proxies)
app.set("trust proxy", true);

// --- Helmet setup ---
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// enable response compression
app.use(compression());

// parse bodies/cookies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Environment
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "https://richdrop.online";
const MONGO_URL =
  process.env.MONGO_URL ||
  process.env.MONGO_URI ||
  "mongodb+srv://sreeramkumark:sreeram005@richdrop.j1wphym.mongodb.net/?appName=richdrop";
const JWT_SECRET = process.env.JWT_SECRET || "fallback_dev_secret";
const COOKIE_NAME = process.env.COOKIE_NAME || "token";

// warn if JWT secret looks placeholder-ish
if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET === "6303696c4fe644a388efb1cb5be78547"
) {
  console.warn(
    "Warning: JWT_SECRET may be a placeholder. Set a secure secret in server/.env for production."
  );
}

// ----------------------
// Robust MongoDB connect
// ----------------------
async function connectDB({ exitOnFail = true } = {}) {
  if (!MONGO_URL) {
    console.error(
      "MONGO_URL is not set. Please set MONGO_URL in server/.env (see .env.example)."
    );
    if (exitOnFail) process.exit(1);
    return;
  }

  // Helpful hint: ensure password is URL encoded if it contains @, :, /, #
  if (MONGO_URL.includes("<") || MONGO_URL.includes(">")) {
    console.warn(
      "MONGO_URL contains angle-brackets. Replace placeholders and URL-encode special characters in the password."
    );
  }

  try {
    await mongoose.connect(MONGO_URL, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log("Connected to MongoDB");

    // --- Register core models early so populate() won't fail later ---
    try {
      const modelNamesToPreload = [
        "Customer",
        "Order",
        "Product",
        "Payment",
        "User",
      ];
      modelNamesToPreload.forEach((mName) => {
        try {
          const p = path.join(__dirname, "models", mName);
          if (fs.existsSync(p + ".js") || fs.existsSync(p)) {
            require(p);
          }
        } catch (e) {
          // ignore individual model load failures
        }
      });
      console.log(
        "Core models preloaded (attempted):",
        modelNamesToPreload.join(", ")
      );
    } catch (e) {
      console.warn("Model preload warning:", e && e.message);
    }
  } catch (err) {
    console.error(
      "MongoDB connection error:",
      err && err.message ? err.message : err
    );
    // Helpful tips:
    if (
      err &&
      err.message &&
      err.message.toLowerCase().includes("authentication failed")
    ) {
      console.error(
        "Auth failed. Check DB user credentials, ensure password is URL-encoded, and that the user exists in MongoDB Atlas."
      );
    }
    if (exitOnFail) process.exit(1);
  }
}

// call connectDB before mounting routes which may require models
connectDB().catch((e) => {
  console.error("connectDB failed:", e && e.message ? e.message : e);
  process.exit(1);
});

// CORS - allow only configured client origin and credentials
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
  })
);
app.options("*", cors({ origin: CLIENT_ORIGIN, credentials: true }));

// Serve uploads folder (dev).
const UPLOADS_DIR = path.join(__dirname, "uploads");
const uploadsStaticOptions = {
  setHeaders: (res, filePath) => {
    res.setHeader("Access-Control-Allow-Origin", CLIENT_ORIGIN);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  },
};
if (fs.existsSync(UPLOADS_DIR)) {
  app.use("/uploads", express.static(UPLOADS_DIR, uploadsStaticOptions));
  console.log("Static uploads served from:", UPLOADS_DIR);
} else {
  // ensure uploads dir exists to avoid ENOENT when writing files later
  try {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    app.use("/uploads", express.static(UPLOADS_DIR, uploadsStaticOptions));
    console.log("Created and serving uploads from:", UPLOADS_DIR);
  } catch (e) {
    console.warn("Could not create uploads directory:", e && e.message);
  }
}

// --- OPTIONAL auth middleware mount (populates req.user when token present) ---
try {
  const { optionalAuth } = require("./middleware/auth");
  if (typeof optionalAuth === "function") {
    app.use(optionalAuth);
    console.log(
      "optionalAuth middleware mounted (req.user will be set when token provided)."
    );
  } else {
    console.log("optionalAuth not exported as a function - skipped.");
  }
} catch (err) {
  console.warn(
    "optionalAuth middleware not found or failed to load:",
    err.message || err
  );
}

// Helper: safe require and mount router at explicit literal path
function safeMountRouter(modulePath, mountPath) {
  const full = path.join(__dirname, modulePath);
  if (fs.existsSync(full + ".js") || fs.existsSync(full)) {
    try {
      const router = require(full);
      app.use(mountPath, router);
      console.log(`Mounted ${mountPath} -> ${modulePath}`);
    } catch (err) {
      console.error(
        `Failed to mount ${modulePath} at ${mountPath}:`,
        err.message || err
      );
    }
  } else {
    console.log(`Skipping mount: ${modulePath} (not found)`);
  }
}

// Mount routers (core)
safeMountRouter("./routes/auth", "/api/auth");
safeMountRouter("./routes/orderRoutes", "/api/orders");
safeMountRouter("./routes/adminOrders", "/admin");

safeMountRouter("./routes/publicProducts", "/api/products");
safeMountRouter("./routes/reviewRoutes", "/reviews");
safeMountRouter("./routes/cartRoutes", "/api/cart");
safeMountRouter("./routes/wishlistRoutes", "/api/wishlist");
// NOTE: the old 'paymentVerify' route is replaced by ./routes/payments
// so do NOT mount any legacy paymentVerify route here.
safeMountRouter("./routes/requests", "/api/requests");
safeMountRouter("./routes/addressRoutes", "/api/addresses");
safeMountRouter("./routes/profile", "/");
safeMountRouter("./routes/admin/index", "/api/admin");

// Mount the new payments routes (create payment + admin list/status)
safeMountRouter("./routes/payments", "/api/payments");
safeMountRouter("./routes/admin/payments", "/api/admin/payments");
safeMountRouter("./routes/payments", "/api/payments");

// keep legacy admin mounts if they exist
safeMountRouter("./routes/admin", "/api/admin");
safeMountRouter("./routes/admin.js", "/api/admin");
safeMountRouter("./routes/adminProducts", "/api/admin/products");
// server/index.js (add near other safeMountRouter calls)
safeMountRouter("./routes/admin/users", "/api/admin/users");

// Legacy reviewRoutes.js fallback
const legacyReview = path.join(__dirname, "reviewRoutes.js");
if (fs.existsSync(legacyReview)) {
  try {
    const r = require(legacyReview);
    app.use("/reviews", r);
    console.log("Mounted legacy /reviews -> reviewRoutes.js");
  } catch (err) {
    console.warn("Could not mount legacy reviewRoutes.js:", err.message || err);
  }
}

// GET /me endpoint (unchanged)
app.get("/me", async (req, res) => {
  try {
    const cookieToken = req.cookies && req.cookies[COOKIE_NAME];
    const authHeader = req.header("Authorization");
    const headerToken =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : null;
    const token = cookieToken || headerToken;

    if (!token)
      return res.status(401).json({ error: "Not authenticated (no token)" });

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET || JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    // Try to fetch user from common models
    try {
      const tryModels = [
        path.join(__dirname, "models", "User"),
        path.join(__dirname, "models", "Customer"),
        path.join(__dirname, "models", "Customer.js"),
        path.join(__dirname, "models", "User.js"),
      ];

      for (const modelPath of tryModels) {
        if (fs.existsSync(modelPath + ".js") || fs.existsSync(modelPath)) {
          try {
            const Model = require(modelPath);
            if (Model && typeof Model.findById === "function") {
              const user = await Model.findById(payload.id).lean();
              if (user) {
                if (user.password) delete user.password;
                return res.json(user);
              }
            }
          } catch (innerErr) {
            console.warn(
              `model ${modelPath} require failed:`,
              innerErr.message
            );
            continue;
          }
        }
      }
    } catch (err) {
      console.warn(
        "Warning: could not fetch user from models folder:",
        err.message || err
      );
    }

    return res.json(payload);
  } catch (err) {
    console.error("GET /me error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

app.post("/logout", (req, res) => {
  try {
    // Clear cookie for cross-site contexts as well
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: "none", // <- updated to support cross-site cookie clearing
      secure: process.env.NODE_ENV === "production",
    });
  } catch (err) {}
  return res.json({ ok: true });
});

app.get("/health", (req, res) =>
  res.json({ ok: true, env: process.env.NODE_ENV || "development" })
);

// Create HTTP server and attach Socket.IO
const server = http.createServer(app);
const { Server } = require("socket.io");
const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN, methods: ["GET", "POST"], credentials: true },
});

// Try to attach optional realtime-shipping util (if present)
try {
  const attachShippingRealtime = require("./utils/realtime-shipping");
  if (typeof attachShippingRealtime === "function") {
    try {
      attachShippingRealtime(io);
      console.log("Attached realtime-shipping util to io.");
    } catch (e) {
      console.warn("Failed to attach realtime-shipping util:", e && e.message);
    }
  }
} catch (e) {
  // file not present or other error — ignore
}

// Emit instrumentation (optional)
try {
  if (typeof io !== "undefined" && io) {
    (function () {
      const originalEmit = io.emit.bind(io);
      io.emit = function (event, ...args) {
        try {
          console.log(
            "[IO EMIT] event=",
            event,
            "args=",
            args && args.length ? args[0] : undefined
          );
        } catch (e) {}
        return originalEmit(event, ...args);
      };
      const originalTo = io.to.bind(io);
      io.to = function (room) {
        try {
          console.log("[IO TO] room=", room);
        } catch (e) {}
        return originalTo(room);
      };
    })();
  }
} catch (e) {
  console.warn("Emit instrumentation failed to attach", e && e.message);
}

// Socket handshake/auth
const verifyToken = (token) => {
  if (!token) return null;
  try {
    if (token.startsWith("Bearer ")) token = token.slice(7);
  } catch (e) {}
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || JWT_SECRET);
    return payload;
  } catch (err) {
    return null;
  }
};

io.use((socket, next) => {
  try {
    const hs = socket.handshake || {};
    console.log(
      "[socket.handshake] auth keys:",
      Object.keys(hs.auth || {}),
      " cookie?",
      !!(hs.headers && hs.headers.cookie)
    );

    // Prefer token from auth payload
    let token = hs.auth && hs.auth.token ? hs.auth.token : null;

    // If not provided, try cookie (server-side parsing)
    if (!token && hs.headers && hs.headers.cookie) {
      try {
        const parsed = cookie.parse(hs.headers.cookie || "");
        token = parsed[process.env.COOKIE_NAME || COOKIE_NAME] || null;
      } catch (e) {
        console.warn("[socket.auth] cookie parse failed:", e && e.message);
      }
    }

    // Allow anonymous sockets for public realtime events.
    if (!token) {
      socket.userId = null;
      socket.userPayload = null;
      console.log(
        "[socket.auth] no token provided; allowing anonymous socket."
      );
      return next();
    }

    // try verifying token if present
    let payload;
    try {
      payload = verifyToken(token);
    } catch (err) {
      payload = null;
    }

    if (payload) {
      const userId =
        payload && (payload.id || payload._id || payload.userId)
          ? payload.id || payload._id || payload.userId
          : null;
      if (userId) {
        socket.userId = userId;
        socket.userPayload = payload;
        console.log(
          "[socket.auth] verified userId=",
          userId,
          "socket:",
          socket.id
        );
      } else {
        socket.userId = null;
        socket.userPayload = payload;
        console.warn(
          "[socket.auth] token present but missing user id; allowing socket."
        );
      }
      return next();
    } else {
      console.warn(
        "[socket.auth] token present but invalid/expired; allowing anonymous socket."
      );
      socket.userId = null;
      socket.userPayload = null;
      return next();
    }
  } catch (err) {
    console.error("[socket.auth] unexpected error:", err && err.message);
    return next();
  }
});

app.set("io", io);

// CustomerModel try (for admin checks)
let CustomerModel = null;
try {
  CustomerModel = require(path.join(__dirname, "models", "Customer"));
  console.log("Customer model loaded for socket role-checks.");
} catch (err) {
  console.log(
    "Customer model not loaded; admin join DB-checks will be disabled."
  );
}

// Utility: best-effort persist of shipping draft to Order model
async function persistShippingDraft(orderId, safeDraft) {
  try {
    // require safely — if model missing, bail
    const modelPath = path.join(__dirname, "models", "Order");
    if (!fs.existsSync(modelPath + ".js") && !fs.existsSync(modelPath)) return;
    const Order = require(modelPath);
    if (!Order || typeof Order.findOneAndUpdate !== "function") return;
    const filter = {
      $or: [
        { _id: orderId },
        { orderId: orderId },
        { id: orderId },
        { "meta.orderId": orderId },
        { "payment.orderId": orderId },
      ],
    };
    const update = {
      $set: { shippingDraft: safeDraft, updatedAt: new Date() },
    };
    // do not upsert; only update existing orders
    await Order.findOneAndUpdate(filter, update).exec();
  } catch (err) {
    console.warn("persistShippingDraft error:", err && err.message);
  }
}

// Socket connection handler
io.on("connection", (socket) => {
  console.log("Socket connected", socket.id);

  try {
    if (socket.userId) {
      const room = `user_${socket.userId}`;
      socket.join(room);
      console.log(`Socket ${socket.id} joined ${room} (from handshake)`);
    }
  } catch (e) {
    console.warn("Socket initial join error:", e && e.message);
  }

  (async () => {
    try {
      let tokenFromAuth = socket.handshake?.auth?.token || null;

      if (!tokenFromAuth) {
        try {
          const raw = socket.handshake?.headers?.cookie || "";
          const parsed = cookie.parse(raw || "");
          tokenFromAuth = parsed[COOKIE_NAME] || null;
        } catch (err) {
          // ignore
        }
      }

      if (tokenFromAuth) {
        try {
          const payload = verifyToken(tokenFromAuth);
          if (payload) {
            socket.user = payload;

            if (payload?.id) {
              socket.join(`user_${payload.id}`);
              console.log(
                "Socket joined user room:",
                `user_${payload.id}`,
                socket.id
              );
            }

            if (payload?.role === "admin") {
              socket.join("admins");
              console.log(
                "Socket joined admins room (token payload).",
                socket.id
              );
            } else if (CustomerModel && payload?.id) {
              try {
                const doc = await CustomerModel.findById(payload.id).lean();
                if (doc && doc.role === "admin") {
                  socket.join("admins");
                  console.log(
                    "Socket joined admins room (DB check).",
                    socket.id
                  );
                }
              } catch (err) {
                // ignore DB check failure
              }
            }
          } else {
            // invalid/expired token — do not join anything
          }
        } catch (err) {
          // ignore — we allow anonymous sockets
        }
      } else {
        if (socket.userId && CustomerModel) {
          try {
            const doc = await CustomerModel.findById(socket.userId).lean();
            if (doc && doc.role === "admin") {
              socket.join("admins");
              console.log(
                "Socket joined admins room (DB check via userId).",
                socket.id
              );
            }
          } catch (e) {}
        }
      }
    } catch (err) {
      console.warn(
        "Error processing handshake auth token:",
        err.message || err
      );
    }
  })();

  // handlers for explicit join requests from client-side helpers
  socket.on("joinAdmin", async ({ token }) => {
    try {
      if (!token) {
        socket.emit("joinAdmin:failed", { reason: "no_token" });
        return;
      }
      let payload;
      try {
        payload = verifyToken(token);
      } catch (err) {
        payload = null;
      }
      if (!payload) {
        socket.emit("joinAdmin:failed", { reason: "invalid_token" });
        return;
      }

      if (payload.role === "admin") {
        socket.join("admins");
        socket.user = payload;
        socket.emit("joinAdmin:ok");
        console.log("Socket joined admins (joinAdmin):", socket.id);
        return;
      }

      if (CustomerModel && payload.id) {
        try {
          const user = await CustomerModel.findById(payload.id).lean();
          if (user && user.role === "admin") {
            socket.join("admins");
            socket.user = payload;
            socket.emit("joinAdmin:ok");
            console.log("Socket joined admins (joinAdmin DB):", socket.id);
            return;
          } else {
            socket.emit("joinAdmin:failed", { reason: "not_admin" });
            return;
          }
        } catch (err) {
          socket.emit("joinAdmin:failed", { reason: "db_error" });
          return;
        }
      }

      socket.emit("joinAdmin:failed", { reason: "not_admin" });
    } catch (err) {
      console.warn("joinAdmin handler error:", err.message || err);
      socket.emit("joinAdmin:failed", { reason: "server_error" });
    }
  });

  socket.on("joinUserRoom", (userId) => {
    if (userId) {
      socket.join(`user_${userId}`);
      console.log("Socket joined user room:", `user_${userId}`, socket.id);
    }
  });

  // --- CORE: Accept shipping drafts from clients and forward to admins/order rooms ---
  socket.on("shipping:draft", async (payload) => {
    try {
      if (!payload || typeof payload !== "object") return;
      const { orderId, draft } = payload;
      // Only forward drafts tied to an existing orderId to avoid leaking pre-order drafts.
      if (!orderId || !draft || typeof draft !== "object") return;

      // sanitize + whitelist fields and limit lengths to avoid huge payloads
      const safeDraft = {
        fullName: draft.fullName ? String(draft.fullName).slice(0, 200) : null,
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

      try {
        // Emit to admin room
        io.to("admins").emit("shipping:draft", { orderId, draft: safeDraft });
        // Also emit to specific order room for any listeners
        io.to(`order_${String(orderId)}`).emit("shipping:draft", {
          orderId,
          draft: safeDraft,
        });
      } catch (e) {
        console.warn("shipping:draft emit failed:", e && e.message);
      }

      // Persist the draft to DB (best-effort, non-blocking)
      persistShippingDraft(orderId, safeDraft).catch(() => {});
    } catch (err) {
      console.warn("shipping:draft handler error", err && err.message);
    }
  });

  socket.on("disconnect", () => {
    console.log("Socket disconnected", socket.id);
  });
});

// start server
server.listen(PORT, () => {
  console.log(
    `Server running on port ${PORT} (CLIENT_ORIGIN=${CLIENT_ORIGIN})`
  );
});
// Export the express app for serverless usage (Vercel) and for a separate local server file.
module.exports = app;

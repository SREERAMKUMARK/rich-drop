// client/src/socket.js
// Robust socket client with safe listener management, JWT handling and helpful helpers.

import { io } from "socket.io-client";

/**
 * Socket URL resolution:
 * - Prefer explicit VITE_SOCKET_URL (set in Vercel)
 * - Fallback to VITE_API_URL (if socket runs on same host as API)
 * - Last fallback to current origin (useful for local dev or same-origin hosting)
 */
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  import.meta.env.VITE_API_URL ||
  (typeof window !== "undefined" ? window.location.origin : "");

// Enable debug logging if env var set
const DEBUG = !!(import.meta.env.VITE_SOCKET_DEBUG || false);

const log = (...args) => DEBUG && console.log("[socket]", ...args);
const warn = (...args) => DEBUG && console.warn("[socket]", ...args);
const debug = (...args) => (DEBUG ? console.debug("[socket]", ...args) : null);

// try to wire to store/actions if available (best-effort)
let store = null;
let cartActions = null;
let wishlistActions = null;
let ordersActions = null;
try {
  // eslint-disable-next-line
  store = require("./store").default;
  try {
    cartActions = require("./store/cartSlice");
  } catch (e) {}
  try {
    wishlistActions = require("./store/wishlistSlice");
  } catch (e) {}
  try {
    ordersActions = require("./store/ordersSlice");
  } catch (e) {}
} catch (e) {
  log("No redux store found — socket will use console-only updates.");
}

// -----------------------
// JWT helpers
// -----------------------
function base64UrlDecode(str) {
  try {
    const s = str.replace(/-/g, "+").replace(/_/g, "/");
    const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    // atob exists in browsers; guard just in case
    if (typeof atob === "function") return atob(s + pad);
    // fallback using Buffer for SSR environments (shouldn't be used in browser)
    return Buffer.from(s + pad, "base64").toString("binary");
  } catch (e) {
    throw new Error("invalid base64");
  }
}

function parseJwtPayload(token) {
  if (!token) return null;
  try {
    const parts = String(token).split(".");
    if (parts.length < 2) return null;
    const payloadJson = base64UrlDecode(parts[1]);
    return JSON.parse(payloadJson);
  } catch (e) {
    return null;
  }
}

export function isJwtExpired(token) {
  if (!token) return true;
  try {
    const payload = parseJwtPayload(token);
    if (!payload || typeof payload.exp === "undefined") return true;
    const now = Date.now() / 1000;
    // treat tokens expiring within the next 5 seconds as expired (safety)
    return Number(payload.exp) <= now + 5;
  } catch (err) {
    return true;
  }
}

// -----------------------
// Storage helpers
// -----------------------
function getStoredToken() {
  try {
    return localStorage.getItem("token") || null;
  } catch (e) {
    return null;
  }
}
function removeStoredToken() {
  try {
    localStorage.removeItem("token");
  } catch (e) {}
}

// -----------------------
// Socket instance + management
// -----------------------
let socket = null;
// tracks currently bound handlers so we can remove them cleanly
const boundHandlers = new Map();

function clearBoundHandlers() {
  if (!socket) return;
  for (const [event, handler] of boundHandlers.entries()) {
    try {
      socket.off(event, handler);
    } catch (e) {}
  }
  boundHandlers.clear();
}

function createSocketWithOptions(opts = {}) {
  let token = opts.token ?? getStoredToken();
  if (token && isJwtExpired(token)) {
    try {
      console.warn(
        "[socket] token expired or near-expiry -> removing stored token"
      );
      removeStoredToken();
    } catch (e) {}
    token = null;
  }

  const baseOptions = {
    autoConnect: true,
    withCredentials: true, // required for cookie-based handshake auth
    auth: token ? { token } : {},
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    // prefer websocket but allow polling fallback
    transports: ["websocket", "polling"],
  };
  const finalOpts = Object.assign({}, baseOptions, opts.socketOptions || {});
  return io(SOCKET_URL, finalOpts);
}

function exposeSocketToWindow(sck) {
  try {
    if (typeof window !== "undefined") window.socket = sck;
  } catch (e) {}
}

// -----------------------
// Debug + app listeners (idempotent binding)
// -----------------------
function bindDebugListeners() {
  if (!socket) return;

  // remove previous bindings
  clearBoundHandlers();

  // helper to bind and remember
  function bind(event, handler) {
    try {
      socket.on(event, handler);
      boundHandlers.set(event, handler);
    } catch (e) {
      warn("bind failed", event, e && e.message);
    }
  }

  bind("connect", () => {
    debug("connected ->", socket.id);
    try {
      const token = getStoredToken();
      if (token && !isJwtExpired(token)) {
        // some servers expect an event after connect — best-effort
        safeEmit("auth:reconnect", { token });
      }
    } catch (e) {}
  });

  bind("connect_error", (err) => {
    try {
      console.error("[socket] connect_error:", err && (err.message || err));
    } catch (e) {}
  });

  bind("disconnect", (reason) => {
    warn("disconnect:", reason);
  });

  bind("error", (err) => {
    warn("socket error:", err);
  });

  // application-specific events
  bind("cart:updated", (payload) => {
    try {
      log("cart:updated", payload);
      if (store && cartActions) {
        if (typeof cartActions.setCart === "function") {
          store.dispatch(cartActions.setCart(payload.cart || payload));
        } else if (typeof cartActions.replace === "function") {
          store.dispatch(cartActions.replace(payload.cart || payload));
        } else {
          store.dispatch({
            type: "cart/set",
            payload: payload.cart || payload,
          });
        }
      } else {
        console.log("cart updated (no store):", payload);
      }
    } catch (e) {
      warn("cart:updated handler error", e && e.message);
    }
  });

  bind("wishlist:updated", (payload) => {
    try {
      log("wishlist:updated", payload);
      if (store && wishlistActions) {
        if (typeof wishlistActions.setWishlist === "function") {
          store.dispatch(
            wishlistActions.setWishlist(payload.wishlist || payload)
          );
        } else {
          store.dispatch({
            type: "wishlist/set",
            payload: payload.wishlist || payload,
          });
        }
      } else {
        console.log("wishlist updated (no store):", payload);
      }
    } catch (e) {
      warn("wishlist:updated handler error", e && e.message);
    }
  });

  bind("order:created", (order) => {
    try {
      log("order:created", order);
      if (store && ordersActions) {
        if (typeof ordersActions.addOrder === "function") {
          store.dispatch(ordersActions.addOrder(order));
        } else {
          store.dispatch({ type: "orders/add", payload: order });
        }
      } else {
        console.log("order created (no store):", order);
      }
    } catch (e) {
      warn("order:created handler error", e && e.message);
    }
  });

  bind("order:updated", (order) => {
    try {
      log("order:updated", order);
      if (store && ordersActions) {
        if (typeof ordersActions.updateOrder === "function") {
          store.dispatch(ordersActions.updateOrder(order));
        } else {
          store.dispatch({ type: "orders/update", payload: order });
        }
      } else {
        console.log("order updated (no store):", order);
      }
    } catch (e) {
      warn("order:updated handler error", e && e.message);
    }
  });

  bind("payment:updated", (payload) => {
    try {
      log("payment:updated", payload);
      if (store) {
        store.dispatch({ type: "payments/update", payload });
      } else {
        console.log("payment updated (no store):", payload);
      }
    } catch (e) {
      warn("payment:updated handler error", e && e.message);
    }
  });

  bind("admin:product:changed", (data) => {
    log("admin:product:changed", data);
  });

  bind("joinAdmin:ok", () => log("joinAdmin:ok"));
  bind("joinAdmin:failed", (info) => warn("joinAdmin:failed", info));
}

// -----------------------
// Initialize default socket (browser only)
// -----------------------
function initDefaultSocket() {
  try {
    if (typeof window === "undefined") return;
    if (!socket) {
      socket = createSocketWithOptions();
      bindDebugListeners();
      exposeSocketToWindow(socket);
    } else {
      // rebind (idempotent) if socket exists
      bindDebugListeners();
      exposeSocketToWindow(socket);
    }
  } catch (e) {
    warn("Failed to init socket:", e && e.message);
  }
}

// run default init only in browser environments
if (typeof window !== "undefined") {
  initDefaultSocket();
}

// -----------------------
// Public API
// -----------------------
export function connectWithToken(token) {
  if (token && isJwtExpired(token)) {
    try {
      removeStoredToken();
    } catch (e) {}
    console.warn("[socket] connectWithToken: provided token is expired");
    token = null;
  }

  try {
    if (socket) {
      try {
        clearBoundHandlers();
        socket.removeAllListeners();
        socket.disconnect();
      } catch (e) {}
      socket = null;
      if (typeof window !== "undefined") window.socket = null;
    }
  } catch (err) {
    warn("disconnect error:", err?.message || err);
  }

  socket = createSocketWithOptions({
    token,
    socketOptions: { autoConnect: false },
  });
  bindDebugListeners();
  exposeSocketToWindow(socket);
  try {
    socket.connect();
  } catch (e) {
    warn("socket.connect failed:", e && e.message);
  }
  return socket;
}

// **Added** named export `connect` for consumers that import `connect`
// (keeps compatibility with code that expects `connect`).
export function connect(token) {
  return connectWithToken(token);
}

export function safeEmit(event, ...args) {
  try {
    if (!socket) {
      warn(
        "safeEmit: socket not initialized — creating default and retrying once"
      );
      initDefaultSocket();
      if (!socket) return;
    }
    if (socket.connected) {
      socket.emit(event, ...args);
    } else {
      log(`safeEmit: socket disconnected — will connect and emit ${event}`);
      const onConnect = () => {
        try {
          socket.emit(event, ...args);
        } catch (e) {
          warn("emit after connect failed", e && e.message);
        } finally {
          socket.off("connect", onConnect);
        }
      };
      socket.on("connect", onConnect);
      try {
        socket.connect();
      } catch (e) {}
    }
  } catch (err) {
    warn("safeEmit failed:", err?.message || err);
  }
}

export function joinUserRoom(userId) {
  if (!userId) return;
  safeEmit("joinUserRoom", userId);
  log("joinUserRoom ->", userId);
}

export function joinAdmin(token) {
  safeEmit("joinAdmin", { token });
  log("joinAdmin emitted (token present? ->", !!token, ")");
}

export function isConnected() {
  return !!(socket && socket.connected);
}

export function ensureConnected() {
  try {
    if (!socket) {
      initDefaultSocket();
    }
    if (socket && !socket.connected) socket.connect();
  } catch (err) {
    warn("ensureConnected failed:", err?.message || err);
  }
}

export function disconnectSocket() {
  try {
    if (socket) {
      clearBoundHandlers();
      socket.removeAllListeners();
      socket.disconnect();
      socket = null;
      if (typeof window !== "undefined") window.socket = null;
    }
  } catch (err) {
    warn("disconnectSocket failed:", err?.message || err);
  }
}

export default socket;

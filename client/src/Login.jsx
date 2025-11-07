// client/src/Login.jsx
import React, { useContext, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "./api";
import { useCart } from "./CartContext"; // optional; ok if missing
import AuthContext from "./context/AuthContext"; // optional; ok if missing

// Socket helpers: default socket and connectWithToken (recreates socket with token)
import socket, { connectWithToken } from "./socket";

export default function Login() {
  const navigate = useNavigate();
  const authCtx = useContext(AuthContext || React.createContext(null));
  // call hook at top-level (if useCart is not a function, use null)
  const cartCtx = typeof useCart === "function" ? useCart() : null;

  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setFormData((s) => ({ ...s, [e.target.name]: e.target.value }));

  const tryLoadMe = async () => {
    try {
      const meRes = await api.get("/me");
      const meData = meRes?.data;
      const meUser = meData?.user ?? meData;
      return meUser || null;
    } catch (err) {
      return null;
    }
  };

  const callIfExists = async (fnOrName, ...args) => {
    try {
      if (!cartCtx) return null;
      if (typeof fnOrName === "function") {
        return await fnOrName(...args);
      }
      const fn = cartCtx[fnOrName];
      if (typeof fn === "function") return await fn(...args);
    } catch (e) {
      console.warn(`cartCtx.${fnOrName} failed:`, e && e.message);
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      // Primary login call
      const res = await api.post("/api/auth/login", formData);
      console.log("Login response:", res?.data);

      // Accept multiple response shapes
      let user = null;
      const payload = res?.data;

      if (!payload) {
        user = await tryLoadMe();
      } else if (typeof payload === "string") {
        if (payload.toLowerCase().includes("success")) {
          user = await tryLoadMe();
        } else {
          throw new Error(payload);
        }
      } else if (payload.user) {
        user = payload.user;
      } else if (payload.email || payload.name || payload._id || payload.id) {
        user = payload;
      } else {
        user = await tryLoadMe();
      }

      // --- NEW: handle token / cookie and reconnect socket ---
      try {
        const returnedToken = res?.data?.token || null;
        if (returnedToken) {
          try {
            localStorage.setItem("token", returnedToken);
          } catch (e) {
            console.warn(
              "Could not write token to localStorage:",
              e?.message || e
            );
          }
          try {
            connectWithToken(returnedToken);
            console.log("[login] socket reconnected with token handshake");
          } catch (e) {
            console.warn("[login] connectWithToken failed:", e?.message || e);
          }
        } else {
          try {
            if (socket) {
              try {
                socket.removeAllListeners();
              } catch (e) {}
              try {
                socket.disconnect();
              } catch (e) {}
              socket.connect();
              console.log(
                "[login] socket reconnected to pick up httpOnly cookie"
              );
            }
          } catch (e) {
            console.warn(
              "[login] cookie-based socket reconnect failed:",
              e?.message || e
            );
          }
        }
      } catch (e) {
        console.warn(
          "[login] token/cookie socket handling error:",
          e?.message || e
        );
      }
      // --- END token/cookie & socket handling ---

      if (!user) {
        const msg =
          (res?.data && (res.data.error || JSON.stringify(res.data))) ||
          "Login failed: no user returned";
        alert(msg);
        return;
      }

      // populate AuthContext if available
      try {
        if (authCtx && typeof authCtx.setUser === "function") {
          authCtx.setUser(user);
        }
      } catch (err) {
        console.warn("AuthContext setUser failed:", err);
      }

      // --- NEW: inform CartContext of logged-in user so it will switch to server mode ---
      try {
        const uid = user?.id || user?._id || user?.userId || null;
        if (uid && cartCtx && typeof cartCtx.setUserId === "function") {
          cartCtx.setUserId(String(uid));
        }
      } catch (e) {
        console.warn("cartCtx.setUserId failed:", e && e.message);
      }

      // cart & wishlist sync (best-effort)
      try {
        await callIfExists("mergeGuestCartToServer");
        await callIfExists("mergeGuestCart");
        await callIfExists("mergeGuestCartToServer");
      } catch (err) {
        console.warn("merge guest cart attempts failed:", err);
      }

      try {
        await callIfExists("syncCartFromServer");
        await callIfExists("fetchCart");
        await callIfExists("syncCartFromServer");
      } catch (err) {
        console.warn("sync cart attempts failed:", err);
      }

      try {
        await callIfExists("syncWishlistFromServer");
        await callIfExists("fetchWishlist");
      } catch (err) {
        console.warn("sync wishlist attempts failed:", err);
      }

      // Redirect
      if (
        user.role === "admin" ||
        (user.email && user.email.toLowerCase().endsWith("@admin.com"))
      ) {
        navigate("/admin/dashboard");
      } else {
        navigate("/dashboard");
      }
    } catch (err) {
      console.error("Login error:", err);
      const msg =
        err?.response?.data?.error ||
        (err?.response?.data && JSON.stringify(err.response.data)) ||
        err?.message ||
        "Login failed";
      alert(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="d-flex justify-content-center align-items-center vh-100 position-relative"
      style={{
        // Make sure the image is in the public folder:
        // client/public/WhatsApp Image 2025-10-26 at 17.58.32_a71f97c0.jpg
        backgroundImage: `url('/WhatsApp Image 2025-10-26 at 17.58.32_a71f97c0.jpg')`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        overflow: "hidden",
      }}
    >
      {/* slightly stronger dark overlay to keep contrast while still showing bg */}
      <div
        className="position-absolute top-0 start-0 w-100 h-100"
        style={{ backgroundColor: "rgba(0,0,0,0.45)", zIndex: 0 }}
      />

      <div
        className="card shadow-lg p-4 position-relative"
        style={{
          width: 400,
          borderRadius: 18,
          zIndex: 1,
          // glass effect with more transparency
          background: "rgba(255,255,255,0.16)",
          border: "1px solid rgba(255,255,255,0.18)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        <h1
          className="text-center mb-3 fw-bold"
          style={{ color: "#e7f6ff", textShadow: "0 2px 6px rgba(0,0,0,0.45)" }}
        >
          Welcome Back
        </h1>
        <h4
          className="text-center mb-4"
          style={{ color: "rgba(255,255,255,0.85)", fontWeight: 500 }}
        >
          Login to Rich Drop
        </h4>

        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label
              htmlFor="email"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your email"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          <div className="mb-4">
            <label
              htmlFor="password"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              value={formData.password}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your password"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          <button
            type="submit"
            className="btn w-100 btn-lg rounded-pill"
            disabled={loading}
            style={{
              background:
                "linear-gradient(90deg, rgba(41,112,255,0.95), rgba(0,168,255,0.9))",
              color: "#fff",
              border: "none",
              height: 50,
              fontWeight: 600,
              boxShadow: "0 6px 18px rgba(20,120,255,0.28)",
            }}
          >
            {loading ? "Signing in..." : "Login"}
          </button>
        </form>

        <p
          className="text-center mt-3 mb-0"
          style={{ color: "rgba(255,255,255,0.85)" }}
        >
          Don’t have an account?{" "}
          <Link
            to="/register"
            className="text-decoration-none fw-semibold"
            style={{ color: "#cbe8ff" }}
          >
            Register
          </Link>
        </p>
      </div>
    </div>
  );
}

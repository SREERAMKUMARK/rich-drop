// client/src/context/AuthContext.jsx
import { createContext, useEffect, useState } from "react";
import api from "../api";
import socket, { joinAdmin, joinUserRoom } from "../socket";

/**
 * AuthContext — unified authentication + realtime integration
 * - Auto-loads user from /me
 * - Connects socket with cookie/token auth
 * - Joins user_<id> or admins room
 * - Disconnects cleanly on logout
 */

const AuthContext = createContext({
  user: null,
  setUser: () => {},
  loading: true,
  logout: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function loadUser() {
      try {
        const res = await api.get("/me");
        if (!mounted) return;

        const u = res?.data?.user ?? res?.data ?? null;

        if (u && typeof u === "object") {
          setUser(u);

          // Try connecting socket (uses cookie for auth)
          try {
            if (!socket.connected) socket.connect();
          } catch (err) {
            console.warn("Socket connect failed:", err?.message);
          }

          // When connected, join correct room
          socket.once("connect", () => {
            try {
              if (u.role === "admin") {
                joinAdmin();
              } else if (u._id || u.id) {
                joinUserRoom(u._id || u.id);
              }
            } catch (e) {
              console.warn("Socket join failed:", e.message);
            }
          });
        } else {
          setUser(null);
        }
      } catch (err) {
        setUser(null);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadUser();

    // Cleanup on unmount
    return () => {
      mounted = false;
      try {
        if (socket && socket.connected) socket.disconnect();
      } catch (err) {
        console.warn("Socket cleanup failed:", err.message);
      }
    };
  }, []);

  // Reconnect socket when user logs in (after setUser)
  useEffect(() => {
    if (!user) return;
    if (!socket.connected) socket.connect();

    socket.once("connect", () => {
      try {
        if (user.role === "admin") joinAdmin();
        else joinUserRoom(user._id || user.id);
      } catch (e) {
        console.warn("Socket join error:", e.message);
      }
    });
  }, [user]);

  // Logout helper
  const logout = async () => {
    try {
      await api.post("/logout");
    } catch {}
    setUser(null);
    try {
      if (socket && socket.connected) socket.disconnect();
    } catch (e) {
      console.warn("Socket disconnect failed:", e.message);
    }
    try {
      localStorage.removeItem("cart");
    } catch {}
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export default AuthContext;

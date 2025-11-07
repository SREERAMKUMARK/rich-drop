// client/src/main.jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { CartProvider } from "./CartContext";
import { AuthProvider } from "./context/AuthContext";

// Tailwind CSS (ensure client/src/index.css contains Tailwind directives)
import "./index.css";

// IMPORTANT: import socket so it initialises once for the whole app.
// client/src/socket.js must export: default socket, and named connectWithToken(token)
import socket, { connectWithToken } from "./socket";

// Recreate/connect socket with stored token if present (keeps handshake authenticated)
try {
  const token = localStorage.getItem("token");
  if (token) {
    // recreate socket with token in handshake
    connectWithToken(token);
  } else {
    // ensure default socket (created by import) is connected
    if (socket && typeof socket.connect === "function" && !socket.connected) {
      try {
        socket.connect();
      } catch (e) {
        // ignore connect errors (will reconnect automatically)
      }
    }
  }
} catch (e) {
  // ignore storage errors (some browsers block localStorage)
  // console.warn("Socket token init warning:", e && e.message);
}

const root = document.getElementById("root");
if (!root) throw new Error("Root element #root not found");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <App />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);

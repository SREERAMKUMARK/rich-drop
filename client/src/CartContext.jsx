// client/src/CartContext.jsx
import { createContext, useContext, useEffect, useState } from "react";
import api from "./api"; // axios instance configured to send cookies or Authorization header

const CartContext = createContext();
export const useCart = () => useContext(CartContext);

export const CartProvider = ({ children }) => {
  // localStorage key
  const STORAGE_KEY = "cart";

  // guest cart load
  const loadGuestCart = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };

  const [cart, setCart] = useState(loadGuestCart);
  const [userId, setUserId] = useState(null); // set this after login

  useEffect(() => {
    try {
      // persist guest cart only when not logged in
      if (!userId) localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {}
  }, [cart, userId]);

  const normalizeQty = (v) => Math.max(1, Math.floor(Number(v) || 1));

  const normalizeId = (idOrItem) => {
    if (!idOrItem) return "";
    if (typeof idOrItem === "string") return idOrItem;
    if (idOrItem.id) return String(idOrItem.id);
    if (idOrItem._id) return String(idOrItem._id);
    if (idOrItem.productId) return String(idOrItem.productId);
    return String(idOrItem);
  };

  // ---------- Server sync helpers (use /api/cart endpoints) ----------
  const fetchCart = async () => {
    if (!userId) {
      setCart(loadGuestCart());
      return;
    }
    try {
      const res = await api.get(`/api/cart`); // server route mounted at /api/cart
      const serverCart = res?.data || { items: [] };
      const items = serverCart.items || [];
      const normalized = items.map((it) => {
        const pid =
          it.productId && (it.productId._id || it.productId.id)
            ? it.productId._id || it.productId.id
            : it.productId;
        return {
          id: String(pid),
          name:
            it.productId && it.productId.name ? it.productId.name : undefined,
          price:
            it.productId && it.productId.price ? it.productId.price : undefined,
          quantity: it.quantity || 1,
        };
      });
      setCart(normalized);
    } catch (err) {
      console.warn("fetchCart error", err);
    }
  };

  const mergeGuestCart = async () => {
    if (!userId) return;
    const guest = loadGuestCart();
    if (!guest.length) {
      await fetchCart();
      return;
    }
    try {
      // If you implement a bulk merge endpoint, call it here.
      // Fallback: call /api/cart/add for each item.
      for (const it of guest) {
        try {
          await api.post("/api/cart/add", {
            productId: it.id,
            qty: it.quantity || 1,
          });
        } catch (e) {
          console.warn("mergeGuestCart single add failed", e && e.message);
        }
      }
      localStorage.removeItem(STORAGE_KEY);
      await fetchCart();
    } catch (err) {
      console.warn("mergeGuestCart error", err);
    }
  };

  // ---------- CRUD actions (guest or logged-in) ----------
  const addToCart = async (product, qty = 1) => {
    const id = normalizeId(product);
    const qtyToAdd = normalizeQty(qty);
    const existing = cart.find((c) => normalizeId(c.id) === id);

    if (!userId) {
      // guest: update local storage state
      setCart((prev) => {
        if (existing) {
          return prev.map((p) =>
            normalizeId(p.id) === id
              ? { ...p, quantity: normalizeQty((p.quantity || 0) + qtyToAdd) }
              : p
          );
        }
        const meta =
          product && typeof product === "object"
            ? { name: product.name, price: product.price, image: product.image }
            : {};
        return [...prev, { id, ...meta, quantity: qtyToAdd }];
      });
      return;
    }

    // logged-in: call server
    try {
      const res = await api.post("/api/cart/add", {
        productId: id,
        qty: qtyToAdd,
      });
      const items = (res && res.data && res.data.items) || [];
      const normalized = items.map((it) => {
        const pid =
          it.productId && (it.productId._id || it.productId.id)
            ? it.productId._id || it.productId.id
            : it.productId;
        return {
          id: String(pid),
          name:
            it.productId && it.productId.name ? it.productId.name : undefined,
          price:
            it.productId && it.productId.price ? it.productId.price : undefined,
          quantity: it.quantity || 1,
        };
      });
      setCart(normalized);
      return normalized;
    } catch (err) {
      console.warn("addToCart server error", err);
      throw err;
    }
  };

  const removeFromCart = async (idArg) => {
    const id = normalizeId(idArg);
    if (!userId) {
      setCart((prev) => prev.filter((p) => normalizeId(p.id) !== id));
      return;
    }
    try {
      const res = await api.post("/api/cart/remove", { productId: id });
      const items = (res && res.data && res.data.items) || [];
      const normalized = items.map((it) => {
        const pid =
          it.productId && (it.productId._id || it.productId.id)
            ? it.productId._id || it.productId.id
            : it.productId;
        return {
          id: String(pid),
          name:
            it.productId && it.productId.name ? it.productId.name : undefined,
          price:
            it.productId && it.productId.price ? it.productId.price : undefined,
          quantity: it.quantity || 1,
        };
      });
      setCart(normalized);
      return normalized;
    } catch (err) {
      console.warn("removeFromCart server error", err);
      throw err;
    }
  };

  const clearCart = async () => {
    if (!userId) {
      setCart([]);
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    try {
      await api.post("/api/cart/clear");
      setCart([]);
    } catch (err) {
      console.warn("clearCart error", err);
    }
  };

  const updateQuantity = async (idArg, newQuantity) => {
    const id = normalizeId(idArg);
    const qty = normalizeQty(newQuantity);

    if (!userId) {
      setCart((prev) =>
        prev.map((p) =>
          normalizeId(p.id) === id ? { ...p, quantity: qty } : p
        )
      );
      return;
    }

    try {
      // simple approach: remove then add with desired qty (depends on server impl)
      await api.post("/api/cart/remove", { productId: id });
      await api.post("/api/cart/add", { productId: id, qty });
      await fetchCart();
    } catch (err) {
      console.warn("updateQuantity server error", err);
    }
  };

  const increaseQty = (id) => {
    const item = cart.find((c) => normalizeId(c.id) === normalizeId(id));
    const next = (item ? Number(item.quantity) : 0) + 1;
    updateQuantity(id, next);
  };

  const decreaseQty = (id) => {
    const item = cart.find((c) => normalizeId(c.id) === normalizeId(id));
    const next = Math.max(1, (item ? Number(item.quantity) : 1) - 1);
    updateQuantity(id, next);
  };

  const totalItems = cart.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  const totalPrice = cart.reduce(
    (s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0),
    0
  );

  // Auto fetch when userId changes
  useEffect(() => {
    if (userId) {
      // when logging in, merge guest cart then fetch server cart
      (async () => {
        try {
          await mergeGuestCart();
        } catch (e) {}
        await fetchCart();
      })();
    } else {
      // logged out -> restore guest cart
      setCart(loadGuestCart());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const value = {
    cart,
    addToCart,
    removeFromCart,
    clearCart,
    updateQuantity,
    increaseQty,
    decreaseQty,
    totalItems,
    totalPrice,
    fetchCart,
    mergeGuestCart,
    setUserId,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export default CartContext;

// client/src/admin/AdminOrders.jsx
import { useEffect, useState } from "react";
import api from "../api";
import socket, { ensureConnected, joinAdmin, safeEmit } from "../socket";
import AdminLayout from "./AdminLayout";

/**
 * AdminOrders
 * - Shows customer address (tries multiple shapes)
 * - On "View" fetches single order details to find shipping if list response lacks it
 * - Keeps socket + status update behavior
 *
 * Modified to listen for 'shipping:draft' socket events and merge the draft into
 * the orders list and selectedOrder modal so admins can see address drafts in realtime.
 */

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/* -------------------------
   Image resolver + placeholder
   ------------------------- */
function resolveImageSrc(imgCandidate) {
  if (!imgCandidate) return null;
  if (typeof imgCandidate === "string") {
    const s = imgCandidate.trim();
    if (!s) return null;
    if (/^https?:\/\//i.test(s) || /^data:/i.test(s) || /^blob:/i.test(s)) {
      return s;
    }
    if (s.startsWith("/")) return `${API_BASE}${s}`;
    if (/^uploads[\\/]/i.test(s) || s.startsWith("uploads/")) {
      return `${API_BASE}/${s.replace(/^[\\/]+/, "")}`;
    }
    if (/\.\w{2,6}$/.test(s)) return `${API_BASE}/uploads/${s}`;
    return `${API_BASE}/${s.replace(/^[\\/]+/, "")}`;
  }
  if (typeof imgCandidate === "object") {
    if (imgCandidate === null) return null;
    if (typeof imgCandidate.url === "string")
      return resolveImageSrc(imgCandidate.url);
    if (typeof imgCandidate.path === "string")
      return resolveImageSrc(imgCandidate.path);
    if (typeof imgCandidate.filename === "string")
      return resolveImageSrc(`/uploads/${imgCandidate.filename}`);
    if (imgCandidate.file && typeof imgCandidate.file === "object")
      return resolveImageSrc(imgCandidate.file.url || imgCandidate.file.path);
  }
  return null;
}

function ImgPlaceholder({ size = 48 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        background: "#f4f6fb",
        display: "grid",
        placeItems: "center",
        fontSize: 12,
        color: "#666",
      }}
    >
      <svg
        width="28"
        height="20"
        viewBox="0 0 24 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="24" height="16" rx="2" fill="#e9eef6" />
        <path d="M3 12l4.5-6 3 4L15 6l6 6" stroke="#b8c5dc" strokeWidth="1" />
      </svg>
    </div>
  );
}

/* -------------------------
   Items list (uses resolver)
   ------------------------- */
function OrderItemsList({ items = [] }) {
  if (!Array.isArray(items) || items.length === 0) {
    return <div className="small text-muted">No items listed</div>;
  }

  return (
    <div style={{ marginTop: 8 }}>
      {items.map((it, idx) => {
        const id = it.id || it._id || it.productId || idx;
        const name =
          it.name ||
          it.title ||
          it.productName ||
          (it.product && (it.product.name || it.product.title)) ||
          "Product";
        const qty = it.quantity ?? it.qty ?? it.count ?? 1;
        const price =
          typeof it.price !== "undefined"
            ? it.price
            : it.unitPrice ??
              it.amount ??
              (it.product && it.product.price) ??
              null;

        const candidates = [
          it.image,
          it.thumbnail,
          it.img,
          it.photo,
          it.imageUrl,
          it.image_url,
          it.product && it.product.image,
          it.product && it.product.images && it.product.images[0],
          it.product && it.product.thumbnail,
          it.product && it.product.photos && it.product.photos[0],
        ];

        let img = null;
        for (const c of candidates) {
          const resolved = resolveImageSrc(c);
          if (resolved) {
            img = resolved;
            break;
          }
        }
        if (!img && it.imagePath && typeof it.imagePath === "string") {
          img = resolveImageSrc(it.imagePath);
        }

        return (
          <div
            key={id}
            className="d-flex align-items-center justify-content-between"
            style={{ gap: 10, marginBottom: 6 }}
          >
            <div className="d-flex align-items-center" style={{ gap: 8 }}>
              {img ? (
                <img
                  src={img}
                  alt={name}
                  width={48}
                  height={48}
                  style={{ objectFit: "cover", borderRadius: 6 }}
                  onError={(e) => {
                    try {
                      e.currentTarget.onerror = null;
                      e.currentTarget.style.display = "none";
                      const parent = e.currentTarget.parentNode;
                      const ph = document.createElement("div");
                      ph.style.width = "48px";
                      ph.style.height = "48px";
                      ph.style.borderRadius = "6px";
                      ph.style.background = "#f4f6fb";
                      ph.style.display = "grid";
                      ph.style.placeItems = "center";
                      ph.innerHTML =
                        '<svg width="28" height="20" viewBox="0 0 24 16" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="24" height="16" rx="2" fill="#e9eef6"/><path d="M3 12l4.5-6 3 4L15 6l6 6" stroke="#b8c5dc" stroke-width="1"/></svg>';
                      parent.insertBefore(ph, e.currentTarget);
                    } catch (err) {}
                  }}
                />
              ) : (
                <ImgPlaceholder />
              )}

              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{name}</div>
                <div className="small text-muted">
                  Qty: {qty} {price != null ? ` • ₹ ${price}` : ""}
                </div>
              </div>
            </div>

            {price != null ? (
              <div className="small fw-bold">
                ₹ {Number(price) * Number(qty)}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------
   Address extractor + formatter
   ------------------------- */
function extractAddress(order = {}) {
  // Tries a sequence of common places where shipping address might live.
  const candidates = [
    order.shipping,
    order.shippingAddress,
    order.shipping_address,
    order.address,
    order.shipping_details,
    order.shippingInfo,
    order.billing,
    order.billingAddress,
    order.billing_address,
    order.customerAddress,
    order.customer_address,
    order.addresses && order.addresses[0],
    order.user &&
      (order.user.address || order.user.shipping || order.user.shippingAddress),
    order.user && order.user.addresses && order.user.addresses[0],
    order.shippingDraft, // include draft here so realtime merged drafts are found
  ];

  for (const c of candidates) {
    if (!c) continue;
    // normalize object shape
    const a = {
      fullName:
        c.fullName ||
        c.full_name ||
        c.name ||
        c.recipient ||
        c.recipientName ||
        c.contactName ||
        null,
      phone:
        c.phone ||
        c.mobile ||
        c.contact ||
        c.contact_number ||
        c.phoneNumber ||
        c.phone_no ||
        null,
      addressLine1:
        c.addressLine1 ||
        c.line1 ||
        c.street ||
        c.address1 ||
        c.address ||
        null,
      addressLine2: c.addressLine2 || c.line2 || c.address2 || null,
      city: c.city || c.town || c.district || null,
      state: c.state || c.region || c.province || null,
      pincode: c.pincode || c.postalCode || c.postcode || c.zip || null,
      email: c.email || c.contactEmail || null,
      label: c.label || c.tag || null,
      raw: c,
    };

    // consider it valid if at least line1 + city exist or fullName present
    const hasSomething =
      (a.addressLine1 && a.city) || a.fullName || a.phone || a.pincode;
    if (hasSomething) return a;
  }
  return null;
}

function formatAddressOneLine(a) {
  if (!a) return "";
  const parts = [];
  if (a.fullName) parts.push(a.fullName);
  if (a.addressLine1) parts.push(a.addressLine1);
  if (a.addressLine2) parts.push(a.addressLine2);
  if (a.city) parts.push(a.city);
  if (a.state) parts.push(a.state);
  if (a.pincode) parts.push(a.pincode);
  return parts.filter(Boolean).join(", ");
}

/* -------------------------
   AdminOrders component
   ------------------------- */
export default function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingMap, setUpdatingMap] = useState({});
  const [selectedOrder, setSelectedOrder] = useState(null);

  const getId = (o) => o._id || o.id || o.orderId;

  const normalizeResponseOrders = (res) => {
    if (!res || typeof res !== "object") return [];
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.data?.orders)) return res.data.orders;
    if (Array.isArray(res.data?.items)) return res.data.items;
    if (Array.isArray(res.data?.data)) return res.data.data;
    if (Array.isArray(res.orders)) return res.orders;
    if (Array.isArray(res)) return res;
    // sometimes server returns { order: {...} } single object
    if (res.data && res.data.order) return [res.data.order];
    if (res.order) return [res.order];
    return [];
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/orders");
      const items = normalizeResponseOrders(res);
      setOrders(items);
    } catch (err) {
      console.warn(
        "Failed to load /api/admin/orders - trying legacy /admin/orders",
        err?.message || err
      );
      try {
        const res2 = await api.get("/admin/orders");
        setOrders(normalizeResponseOrders(res2));
      } catch (err2) {
        console.error(
          "Failed to load admin orders (both paths)",
          err2?.message || err2
        );
        setOrders([]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    try {
      ensureConnected?.();
      try {
        joinAdmin(localStorage.getItem("token"));
      } catch (e) {}
    } catch (e) {}

    load();

    const extractOrder = (payload) => {
      if (!payload) return null;
      if (payload.order && (payload.order._id || payload.order.orderId))
        return payload.order;
      if (payload.data && (payload.data._id || payload.data.orderId))
        return payload.data;
      if (payload._id || payload.id || payload.orderId) return payload;
      if (payload.action && payload.order) return payload.order;
      return null;
    };

    const handleNewOrder = (payload) => {
      try {
        const order = extractOrder(payload);
        if (!order) return;
        setOrders((prev) => {
          const newId = getId(order);
          const exists = prev.some((o) => getId(o) === newId);
          if (exists) return prev.map((o) => (getId(o) === newId ? order : o));
          return [order, ...prev];
        });
      } catch (err) {
        console.warn("handleNewOrder error", err);
        load();
      }
    };

    const handleAdminOrderChanged = (payload) => {
      try {
        if (!payload) return;
        const action = payload.action;
        const order = extractOrder(payload) || payload.order || null;
        if (action === "added" && order) {
          setOrders((prev) => {
            const newId = getId(order);
            if (prev.some((o) => getId(o) === newId)) return prev;
            return [order, ...prev];
          });
        } else if (action === "updated" && order) {
          setOrders((prev) =>
            prev.map((o) => (getId(o) === getId(order) ? order : o))
          );
        } else if (action === "removed" && order) {
          setOrders((prev) => prev.filter((o) => getId(o) !== getId(order)));
        } else {
          load();
        }
      } catch (err) {
        console.warn("handleAdminOrderChanged error", err);
        load();
      }
    };

    // --- shipping draft handler: merge draft into orders + selectedOrder ---
    const handleShippingDraft = (payload) => {
      try {
        if (!payload) return;
        const { orderId, draft } = payload;
        if (!orderId || !draft) return;

        setOrders((prev) => {
          // find match by _id/orderId/id
          const idx = prev.findIndex((o) => {
            const id = o._id || o.id || o.orderId;
            return String(id) === String(orderId);
          });

          if (idx === -1) {
            // Not present in current list. Optionally fetch the order from server here.
            // For now, ignore or you can call load() to refresh.
            return prev;
          }

          const copy = [...prev];
          const original = copy[idx];

          const merged = {
            ...original,
            shippingDraft: draft,
            // mirror into shipping to be compatible with extractAddress()
            shipping: { ...(original.shipping || {}), ...draft },
          };
          copy[idx] = merged;
          return copy;
        });

        // also update the currently selected order modal if it matches
        setSelectedOrder((sel) => {
          if (!sel) return sel;
          const selId = sel._id || sel.id || sel.orderId;
          if (String(selId) === String(orderId)) {
            return {
              ...sel,
              shippingDraft: draft,
              shipping: { ...(sel.shipping || {}), ...draft },
            };
          }
          return sel;
        });
      } catch (e) {
        console.warn("handleShippingDraft error", e);
      }
    };

    try {
      socket.on("order:created", handleNewOrder);
      socket.on("order:new", handleNewOrder);
      socket.on("order:added", handleNewOrder);
      socket.on("admin:order:changed", handleAdminOrderChanged);
      socket.on("order:update", handleAdminOrderChanged);
      socket.on("order:updated", handleAdminOrderChanged);

      // shipping draft listener (realtime drafts from checkout)
      socket.on("shipping:draft", handleShippingDraft);
    } catch (e) {
      console.warn("socket.on attach failed", e && e.message);
    }

    return () => {
      try {
        socket.off("order:created", handleNewOrder);
        socket.off("order:new", handleNewOrder);
        socket.off("order:added", handleNewOrder);
        socket.off("admin:order:changed", handleAdminOrderChanged);
        socket.off("order:update", handleAdminOrderChanged);
        socket.off("order:updated", handleAdminOrderChanged);

        // detach shipping draft listener
        socket.off("shipping:draft", handleShippingDraft);
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch a single order from server (tries both api and legacy path)
  const fetchOrderDetails = async (id) => {
    if (!id) return null;
    try {
      const res = await api.get(`/api/admin/orders/${encodeURIComponent(id)}`);
      return res?.data?.order || res?.data || null;
    } catch (e1) {
      try {
        const res2 = await api.get(`/admin/orders/${encodeURIComponent(id)}`);
        return res2?.data?.order || res2?.data || null;
      } catch (e2) {
        console.warn(
          "fetchOrderDetails failed",
          e1?.message || e2?.message || e2
        );
        return null;
      }
    }
  };

  const updateStatus = async (order, status) => {
    if (!order) return;
    const id = getId(order);
    if (!id) {
      alert("Order id missing");
      return;
    }

    setUpdatingMap((m) => ({ ...m, [id]: true }));

    const optimistic = {
      ...(order || {}),
      status,
      updatedAt: new Date().toISOString(),
    };
    setOrders((prev) => prev.map((o) => (getId(o) === id ? optimistic : o)));

    const tryPostStatus = async (urlBase) => {
      return api.post(`${urlBase}/orders/${encodeURIComponent(id)}/status`, {
        status,
      });
    };

    let res;
    try {
      try {
        res = await tryPostStatus("/api/admin");
      } catch (e1) {
        try {
          res = await tryPostStatus("/admin");
        } catch (e2) {
          throw e2 || e1;
        }
      }

      const updatedOrder =
        res?.data && (res.data.order || res.data)
          ? res.data.order || res.data
          : optimistic;

      setOrders((prev) =>
        prev.map((o) => (getId(o) === getId(updatedOrder) ? updatedOrder : o))
      );

      try {
        safeEmit &&
          safeEmit("admin:order:changed", {
            action: "updated",
            order: updatedOrder,
          });
      } catch (e) {}

      try {
        const uid =
          (updatedOrder.user &&
            (updatedOrder.user._id || updatedOrder.user.id)) ||
          updatedOrder.user ||
          updatedOrder.userId ||
          null;
        if (uid) {
          safeEmit &&
            safeEmit("order:updated", {
              order: updatedOrder,
              orderId: updatedOrder._id || updatedOrder.orderId || id,
              userId: uid,
            });
        } else {
          safeEmit &&
            safeEmit("order:updated", {
              order: updatedOrder,
              orderId: updatedOrder._id || updatedOrder.orderId || id,
            });
        }
      } catch (e) {}
    } catch (err) {
      console.error("updateStatus error", err);
      const msg =
        err?.response?.data?.error || err.message || "Failed to update order";
      alert("Failed to update order: " + msg);
      await load();
    } finally {
      setUpdatingMap((m) => {
        const copy = { ...m };
        delete copy[id];
        return copy;
      });
    }
  };

  return (
    <AdminLayout>
      <div className="card p-3">
        <div className="d-flex justify-content-between mb-3">
          <h5 className="mb-0">Orders</h5>
          <button className="btn btn-sm btn-outline-primary" onClick={load}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border" />
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center text-muted py-4">No orders</div>
        ) : (
          <div className="list-group">
            {orders.map((o) => {
              const id = getId(o);
              const customer =
                o.customerName ||
                o.customerEmail ||
                (o.shipping && (o.shipping.fullName || o.shipping.name)) ||
                (o.user && (o.user.name || o.user.email)) ||
                "Customer";
              const items = o.items || o.lineItems || o.products || [];
              const updating = Boolean(updatingMap[id]);

              // extract and format address
              const addr = extractAddress(o);
              const addrOneLine = formatAddressOneLine(addr);

              return (
                <div
                  key={id}
                  className="list-group-item d-flex justify-content-between align-items-start"
                >
                  <div style={{ flex: 1 }}>
                    <div className="fw-bold">
                      #{o.orderId ?? o._id} — {customer}
                    </div>
                    <div className="small text-muted mb-2">
                      {items.length || 0} items — ₹{" "}
                      {o.total ?? o.amount ?? o.totalAmount ?? "0"}
                    </div>

                    <OrderItemsList items={items} />

                    <div className="small text-muted mt-2">
                      {o.status ? `Status: ${o.status}` : "Status: processing"}{" "}
                      •{" "}
                      {o.createdAt
                        ? new Date(o.createdAt).toLocaleString()
                        : ""}
                    </div>

                    {/* show compact address if available */}
                    {addrOneLine ? (
                      <div className="mt-2">
                        <div className="small text-muted">Shipping:</div>
                        <div
                          className="small"
                          style={{ wordBreak: "break-word" }}
                        >
                          {addrOneLine}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div
                    className="text-end"
                    style={{ marginLeft: 12, minWidth: 170 }}
                  >
                    <div className="small text-muted mb-2">
                      {o.status || "processing"}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexDirection: "column",
                        alignItems: "flex-end",
                      }}
                    >
                      <div>
                        <button
                          className="btn btn-sm btn-outline-success me-2"
                          onClick={() => updateStatus(o, "shipped")}
                          disabled={updating}
                          title={updating ? "Updating..." : "Mark shipped"}
                        >
                          {updating ? "..." : "Mark shipped"}
                        </button>
                        <button
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => {
                            if (!window.confirm("Cancel this order?")) return;
                            updateStatus(o, "cancelled");
                          }}
                          disabled={updating}
                          title={updating ? "Updating..." : "Cancel order"}
                        >
                          {updating ? "..." : "Cancel"}
                        </button>
                      </div>

                      <div style={{ marginTop: 8 }}>
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={async () => {
                            // If the list object already has shipping, just open it.
                            // Otherwise fetch single order details to try and obtain shipping.
                            if (extractAddress(o)) {
                              setSelectedOrder(o);
                              return;
                            }
                            const id = getId(o);
                            if (!id) {
                              setSelectedOrder(o);
                              return;
                            }
                            const fetched = await fetchOrderDetails(id);
                            setSelectedOrder(fetched || o);
                          }}
                        >
                          View
                        </button>
                        {addr ? (
                          <button
                            className="btn btn-sm btn-outline-secondary ms-2"
                            onClick={async () => {
                              // same as View — fetch details if necessary
                              if (extractAddress(o)) {
                                setSelectedOrder(o);
                                return;
                              }
                              const id = getId(o);
                              const fetched = await fetchOrderDetails(id);
                              setSelectedOrder(fetched || o);
                            }}
                            title="View address"
                          >
                            View address
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Address / Order Modal */}
        {selectedOrder && (
          <div
            className="modal d-block"
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            style={{ background: "rgba(0,0,0,0.35)", zIndex: 2000 }}
            onClick={() => setSelectedOrder(null)}
          >
            <div
              className="modal-dialog modal-md modal-dialog-centered"
              role="document"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">Order Details</h5>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setSelectedOrder(null)}
                  />
                </div>
                <div className="modal-body">
                  <div style={{ marginBottom: 8 }}>
                    <div className="small text-muted">Order</div>
                    <div style={{ fontWeight: 700 }}>
                      #{selectedOrder.orderId ?? selectedOrder._id}
                    </div>
                  </div>

                  <div style={{ marginBottom: 8 }}>
                    <div className="small text-muted">Customer</div>
                    <div style={{ fontWeight: 600 }}>
                      {selectedOrder.customerName ||
                        (selectedOrder.user &&
                          (selectedOrder.user.name ||
                            selectedOrder.user.email)) ||
                        selectedOrder.customerEmail ||
                        "Customer"}
                    </div>
                    <div className="small text-muted">
                      {selectedOrder.user && selectedOrder.user.email
                        ? selectedOrder.user.email
                        : selectedOrder.customerEmail || ""}
                    </div>
                  </div>

                  <hr />

                  <div style={{ marginBottom: 8 }}>
                    <div className="small text-muted">Shipping Address</div>
                    {(() => {
                      const a = extractAddress(selectedOrder);
                      if (!a)
                        return (
                          <div className="text-muted">
                            No shipping address found
                          </div>
                        );
                      return (
                        <div>
                          {a.fullName && (
                            <div style={{ fontWeight: 700 }}>{a.fullName}</div>
                          )}
                          <div
                            className="small text-muted"
                            style={{ whiteSpace: "pre-line" }}
                          >
                            {[
                              a.addressLine1,
                              a.addressLine2,
                              [a.city, a.state, a.pincode]
                                .filter(Boolean)
                                .join(", "),
                            ]
                              .filter(Boolean)
                              .join("\n")}
                          </div>
                          <div className="small text-muted mt-2">
                            {a.phone ? <>📞 {a.phone} </> : null}
                            {a.email ? <> • ✉️ {a.email}</> : null}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <hr />

                  <div>
                    <div className="small text-muted">Items</div>
                    <OrderItemsList
                      items={
                        selectedOrder.items ||
                        selectedOrder.lineItems ||
                        selectedOrder.products ||
                        []
                      }
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button
                    className="btn btn-secondary"
                    onClick={() => setSelectedOrder(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

// client/src/AccountPage.jsx
import { jsPDF } from "jspdf";
import "jspdf-autotable";
import { useContext, useEffect, useRef, useState } from "react";
import {
  FaBan,
  FaBox,
  FaEdit,
  FaFilePdf,
  FaMapMarkerAlt,
  FaPhoneAlt,
  FaPlus,
  FaRedo,
  FaSave,
  FaSignOutAlt,
  FaTimes,
  FaTrash,
  FaUser,
} from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import api from "./api";
import AuthContext from "./context/AuthContext";
import socket, { joinUserRoom } from "./socket";

/**
 * AccountPage
 *
 * - Profile: edit + resilient save (tries multiple endpoints)
 * - Orders: list, refresh, details modal, invoice generation
 * - Addresses: list, add, edit, delete (tries /api/addresses and /addresses)
 * - Local checkout draft: show & save-as-address or discard
 * - Realtime socket listening for order/payment updates
 *
 * NOTE: Does NOT change server-side order shipping/address behavior. Admin-facing
 * order address/phone remain untouched by this client code.
 */

const NavItem = ({ active, icon, label, hint, onClick }) => (
  <button
    onClick={onClick}
    className={`d-flex align-items-center gap-2 list-group-item list-group-item-action ${
      active ? "active" : ""
    }`}
    style={{
      borderRadius: 8,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: "12px 14px",
      cursor: "pointer",
    }}
    aria-current={active ? "true" : undefined}
  >
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span
        style={{ width: 28, display: "inline-flex", justifyContent: "center" }}
      >
        {icon}
      </span>
      <span style={{ fontWeight: 600 }}>{label}</span>
    </div>
    {typeof hint !== "undefined" ? (
      <small className="text-muted">{hint}</small>
    ) : null}
  </button>
);

export default function AccountPage() {
  const navigate = useNavigate();
  const { user, setUser: setAuthUser, logout } = useContext(AuthContext);
  const [loadingUser, setLoadingUser] = useState(true);

  const [activeSection, setActiveSection] = useState("profile");
  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [message, setMessage] = useState(null);

  const [loadingOrders, setLoadingOrders] = useState(false);
  const [loadingAddresses, setLoadingAddresses] = useState(false);

  const joinedRoomRef = useRef(false);

  // local shipping draft from CheckoutPage
  const LOCAL_DRAFT_KEY = "shippingDraft";
  const [localShippingDraft, setLocalShippingDraft] = useState(null);

  // Profile edit
  const [editing, setEditing] = useState(false);
  const [profileForm, setProfileForm] = useState({
    name: "",
    email: "",
    phone: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Address editor
  const [editingAddress, setEditingAddress] = useState(null); // null | { _id, ... } for edit | {} for new
  const [addressSaving, setAddressSaving] = useState(false);

  // Orders modal
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Load user & initialize form
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!user) {
          const res = await api.get("/me").catch(() => null);
          const u = res?.data?.user ?? res?.data ?? null;
          if (!u) {
            if (mounted) navigate("/login");
            return;
          }
          if (mounted) setAuthUser(u);
        } else {
          setProfileForm({
            name: user.name || "",
            email: user.email || "",
            phone: user.phone || "",
          });
        }
      } catch (err) {
        console.warn("load user failed", err);
        navigate("/login");
      } finally {
        if (mounted) setLoadingUser(false);
      }
    })();
    return () => (mounted = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // sync profile form when user updates outside
  useEffect(() => {
    if (user) {
      setProfileForm({
        name: user.name || "",
        email: user.email || "",
        phone: user.phone || "",
      });
    }
  }, [user]);

  // Join socket room once for user
  useEffect(() => {
    if (!user) return;
    const userId = user._id || user.id;
    if (!userId || joinedRoomRef.current) return;

    const join = () => {
      try {
        if (!socket.connected) socket.connect();
        joinUserRoom(userId);
        joinedRoomRef.current = true;
        console.log("Joined room", userId);
      } catch (e) {
        console.warn("joinUserRoom failed", e);
      }
    };

    if (socket.connected) join();
    else socket.once("connect", join);

    return () => socket.off("connect", join);
  }, [user]);

  // Realtime order/payment listeners (update user orders view)
  useEffect(() => {
    if (!user) return;
    const onOrderUpdated = (payload) => {
      setOrders((prev) =>
        prev.map((o) => (o._id === payload._id ? { ...o, ...payload } : o))
      );
      setMessage({
        type: "info",
        text: `Order ${String(payload._id).slice(-6)} updated`,
      });
    };
    const onOrderCreated = (payload) => {
      if (String(payload.user) === String(user._id || user.id)) {
        setOrders((prev) => [payload, ...prev]);
        setMessage({
          type: "success",
          text: `New order: ${String(payload._id).slice(-6)}`,
        });
      }
    };
    const onPaymentUpdated = (payload) => {
      setOrders((prev) =>
        prev.map((o) =>
          o._id === payload.orderId
            ? { ...o, paymentStatus: payload.status }
            : o
        )
      );
      setMessage({
        type: "info",
        text: `Payment ${payload.status} for ${String(payload.orderId).slice(
          -6
        )}`,
      });
    };

    socket.on("order:updated", onOrderUpdated);
    socket.on("order:created", onOrderCreated);
    socket.on("payment:updated", onPaymentUpdated);

    return () => {
      socket.off("order:updated", onOrderUpdated);
      socket.off("order:created", onOrderCreated);
      socket.off("payment:updated", onPaymentUpdated);
    };
  }, [user]);

  // Fetchers
  const fetchOrders = async () => {
    setLoadingOrders(true);
    try {
      const res = await api.get("/api/orders");
      setOrders(res.data || []);
    } catch (e) {
      console.warn("fetchOrders", e);
      setMessage({ type: "danger", text: "Failed to fetch orders" });
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchAddresses = async () => {
    setLoadingAddresses(true);
    try {
      const res = await api.get("/api/addresses");
      setAddresses(res.data || []);
    } catch (e) {
      // fallback to legacy
      try {
        const res2 = await api.get("/addresses");
        setAddresses(res2.data || []);
      } catch (err) {
        console.warn("fetchAddresses", e);
        setMessage({ type: "danger", text: "Failed to fetch addresses" });
      }
    } finally {
      setLoadingAddresses(false);
    }
  };

  // Local draft helpers
  const loadLocalDraft = () => {
    try {
      const raw = localStorage.getItem(LOCAL_DRAFT_KEY);
      if (!raw) {
        setLocalShippingDraft(null);
        return;
      }
      setLocalShippingDraft(JSON.parse(raw));
    } catch {
      setLocalShippingDraft(null);
    }
  };

  useEffect(() => {
    loadLocalDraft();
  }, []);

  useEffect(() => {
    if (!user) return;
    if (activeSection === "orders" && orders.length === 0) fetchOrders();
    if (activeSection === "addresses" && addresses.length === 0) {
      fetchAddresses();
      loadLocalDraft();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, user]);

  // Logout
  const handleLogout = async () => {
    try {
      await logout();
      try {
        socket.disconnect();
      } catch {}
      navigate("/login");
    } catch (e) {
      console.warn("logout failed", e);
      navigate("/login");
    }
  };

  // Invoice generator (jsPDF + autotable)
  const downloadInvoice = (order) => {
    try {
      const doc = new jsPDF({ unit: "pt" });
      doc.setFontSize(12);
      doc.text("Invoice", 40, 40);
      doc.setFontSize(10);
      doc.text(`Order ID: ${order._id}`, 40, 60);
      doc.text(`Date: ${new Date(order.createdAt).toLocaleString()}`, 40, 75);
      doc.text(`Customer: ${user?.name}`, 40, 90);
      doc.text(`Email: ${user?.email}`, 40, 105);

      const items = (order.items || []).map((it) => [
        it.name || it.title || "Item",
        it.quantity || it.qty || 1,
        `₹${Number(it.price || it.unitPrice || 0).toFixed(2)}`,
        `₹${(
          (it.quantity || 1) * Number(it.price || it.unitPrice || 0)
        ).toFixed(2)}`,
      ]);

      doc.autoTable({
        startY: 130,
        head: [["Item", "Qty", "Price", "Total"]],
        body: items,
        styles: { fontSize: 9 },
      });

      const finalY = doc.lastAutoTable?.finalY || 160;
      const totals = order.total ?? order.amount ?? 0;
      doc.text(`Grand Total: ₹${Number(totals).toFixed(2)}`, 40, finalY + 20);
      doc.save(`invoice_${order._id}.pdf`);
    } catch (e) {
      console.error("downloadInvoice failed", e);
      setMessage({ type: "danger", text: "Failed to generate invoice" });
    }
  };

  // Robust profile save (tries multiple endpoints)
  const saveProfile = async () => {
    setSavingProfile(true);
    setMessage({ type: "info", text: "Saving profile..." });

    const oldUser = user ? { ...user } : null;
    const optimistic = {
      ...(user || {}),
      name: profileForm.name,
      phone: profileForm.phone,
    };
    setAuthUser(optimistic);

    const payload = { name: profileForm.name, phone: profileForm.phone };
    const endpoints = ["/api/me", "/api/users/me", "/api/auth/me", "/me"];
    let succeeded = false;
    let lastErr = null;

    for (const ep of endpoints) {
      try {
        const res = await api.put(ep, payload).catch(() => null);
        if (res && [200, 201, 204].includes(res.status)) {
          const updated = res.data?.user ?? res.data ?? null;
          if (updated && typeof updated === "object") setAuthUser(updated);
          setMessage({ type: "success", text: "Profile updated." });
          succeeded = true;
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (!succeeded) {
      try {
        const res = await api.patch("/api/me", payload).catch(() => null);
        if (res && [200, 201, 204].includes(res.status)) {
          const updated = res.data?.user ?? res.data ?? null;
          if (updated && typeof updated === "object") setAuthUser(updated);
          setMessage({ type: "success", text: "Profile updated." });
          succeeded = true;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (!succeeded) {
      if (oldUser) setAuthUser(oldUser);
      const errMsg =
        lastErr?.response?.data?.error ||
        lastErr?.message ||
        "Failed to save profile";
      setMessage({ type: "danger", text: errMsg });
    }

    setSavingProfile(false);
    setEditing(false);
  };

  // Address CRUD helpers (add/edit/delete)
  const startAddAddress = () =>
    setEditingAddress({
      label: "",
      line1: "",
      line2: "",
      city: "",
      state: "",
      pincode: "",
      phone: "",
    });
  const startEditAddress = (a) => setEditingAddress({ ...a });

  const cancelAddressEdit = () => setEditingAddress(null);

  const saveAddress = async () => {
    if (!editingAddress) return;
    // basic validation
    if (
      !editingAddress.line1 ||
      !editingAddress.city ||
      !editingAddress.state ||
      !editingAddress.pincode
    ) {
      setMessage({
        type: "warning",
        text: "Please fill required address fields (line1, city, state, pincode).",
      });
      return;
    }
    setAddressSaving(true);
    try {
      const payload = {
        label: editingAddress.label || "Address",
        line1: editingAddress.line1,
        line2: editingAddress.line2,
        city: editingAddress.city,
        state: editingAddress.state,
        pincode: editingAddress.pincode,
        phone: editingAddress.phone,
      };

      let res = null;
      if (editingAddress._id) {
        // update existing
        try {
          res = await api.put(
            `/api/addresses/${encodeURIComponent(editingAddress._id)}`,
            payload
          );
        } catch (e) {
          try {
            res = await api.put(
              `/addresses/${encodeURIComponent(editingAddress._id)}`,
              payload
            );
          } catch (e2) {
            res = null;
          }
        }
      } else {
        // create new
        try {
          res = await api.post("/api/addresses", payload);
        } catch (e) {
          try {
            res = await api.post("/addresses", payload);
          } catch (e2) {
            res = null;
          }
        }
      }

      if (res && [200, 201].includes(res.status)) {
        setMessage({ type: "success", text: "Address saved." });
        fetchAddresses();
        setEditingAddress(null);
      } else {
        throw new Error("Server did not return success");
      }
    } catch (err) {
      console.warn("saveAddress failed", err);
      setMessage({
        type: "danger",
        text:
          err?.response?.data?.error ||
          err?.message ||
          "Failed to save address",
      });
    } finally {
      setAddressSaving(false);
    }
  };

  const deleteAddress = async (addr) => {
    if (!addr || !addr._id) return;
    if (!window.confirm("Delete this address?")) return;
    try {
      let res = null;
      try {
        res = await api.delete(
          `/api/addresses/${encodeURIComponent(addr._id)}`
        );
      } catch (e) {
        try {
          res = await api.delete(`/addresses/${encodeURIComponent(addr._id)}`);
        } catch (e2) {
          res = null;
        }
      }
      if (res && (res.status === 200 || res.status === 204)) {
        setMessage({ type: "success", text: "Address deleted." });
        fetchAddresses();
      } else {
        throw new Error("Server did not return success");
      }
    } catch (err) {
      console.warn("deleteAddress failed", err);
      setMessage({ type: "danger", text: "Failed to delete address" });
    }
  };

  // Save local draft as address
  const saveDraftAsAddress = async () => {
    if (!localShippingDraft) return;
    setMessage({ type: "info", text: "Saving draft as address..." });
    try {
      const payload = {
        label: "Saved from checkout",
        line1:
          localShippingDraft.addressLine1 || localShippingDraft.line1 || "",
        line2:
          localShippingDraft.addressLine2 || localShippingDraft.line2 || "",
        city: localShippingDraft.city || "",
        state: localShippingDraft.state || "",
        pincode: localShippingDraft.pincode || "",
        phone: localShippingDraft.phone || "",
      };

      let res = null;
      try {
        res = await api.post("/api/addresses", payload);
      } catch (e) {
        try {
          res = await api.post("/addresses", payload);
        } catch (e2) {
          res = null;
        }
      }

      if (res && [200, 201].includes(res.status)) {
        setMessage({ type: "success", text: "Address saved from draft." });
        fetchAddresses();
        try {
          localStorage.removeItem(LOCAL_DRAFT_KEY);
        } catch {}
        setLocalShippingDraft(null);
      } else {
        throw new Error("Server did not return success");
      }
    } catch (err) {
      console.warn("saveDraftAsAddress failed", err);
      setMessage({
        type: "danger",
        text:
          err?.response?.data?.error ||
          err?.message ||
          "Failed to save address from draft",
      });
    }
  };

  const discardLocalDraft = () => {
    try {
      localStorage.removeItem(LOCAL_DRAFT_KEY);
      setLocalShippingDraft(null);
      setMessage({ type: "info", text: "Local draft discarded." });
    } catch {
      setMessage({ type: "danger", text: "Failed to discard local draft." });
    }
  };

  if (loadingUser)
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" />
      </div>
    );

  if (!user)
    return (
      <div className="text-center py-5">
        <h4>Please login to continue</h4>
        <button
          className="btn btn-primary mt-3"
          onClick={() => navigate("/login")}
        >
          Login
        </button>
      </div>
    );

  return (
    <div className="container py-5" style={{ maxWidth: 1100 }}>
      {message && (
        <div
          className={`alert alert-${message.type} alert-dismissible fade show`}
          role="alert"
        >
          {message.text}
          <button
            type="button"
            className="btn-close"
            onClick={() => setMessage(null)}
          />
        </div>
      )}

      <div className="row g-4">
        {/* Sidebar */}
        <aside className="col-lg-4 col-md-5">
          <div className="card border-0 shadow-sm mb-3">
            <div className="card-body d-flex gap-3 align-items-center">
              <div
                style={{
                  width: 76,
                  height: 76,
                  borderRadius: 14,
                  display: "grid",
                  placeItems: "center",
                  background: "#eef2ff",
                }}
              >
                <FaUser size={36} className="text-primary" />
              </div>
              <div style={{ flex: 1 }}>
                <div className="d-flex justify-content-between align-items-start">
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 18 }}>
                      {user.name}
                    </div>
                    <div className="small text-muted">{user.email}</div>
                    <div className="small text-muted mt-1">
                      <FaPhoneAlt size={12} className="me-1" />
                      {user.phone || "—"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <button
                      className="btn btn-sm btn-outline-primary"
                      onClick={() => {
                        setEditing(true);
                        setActiveSection("profile");
                      }}
                    >
                      <FaEdit className="me-1" /> Edit
                    </button>
                    <div className="mt-2">
                      <button
                        className="btn btn-sm btn-outline-danger"
                        onClick={handleLogout}
                      >
                        <FaSignOutAlt className="me-1" /> Logout
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="list-group list-group-flush p-2" style={{ gap: 8 }}>
              <NavItem
                active={activeSection === "profile"}
                icon={<FaUser />}
                label="Profile"
                onClick={() => setActiveSection("profile")}
              />
              <NavItem
                active={activeSection === "orders"}
                icon={<FaBox />}
                label="Orders"
                hint={`${orders.length}`}
                onClick={() => setActiveSection("orders")}
              />
              <NavItem
                active={activeSection === "addresses"}
                icon={<FaMapMarkerAlt />}
                label="Addresses"
                onClick={() => setActiveSection("addresses")}
              />
            </div>
          </div>

          <div className="card border-0 shadow-sm p-3">
            <div className="small text-muted">Need help?</div>
            <div className="d-flex gap-2 mt-2">
              <a
                className="btn btn-success btn-sm w-100"
                href="https://wa.me/9843515552"
                target="_blank"
                rel="noreferrer"
              >
                Chat on WhatsApp
              </a>
              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() =>
                  setMessage({
                    type: "info",
                    text: "Support will contact you soon.",
                  })
                }
              >
                Contact
              </button>
            </div>
          </div>
        </aside>

        {/* Main content */}
        <main className="col-lg-8 col-md-7">
          {/* Profile */}
          {activeSection === "profile" && (
            <div className="card border-0 shadow-sm p-4 mb-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="mb-0">Profile</h5>
                {!editing ? (
                  <button
                    className="btn btn-sm btn-outline-primary"
                    onClick={() => setEditing(true)}
                  >
                    <FaEdit className="me-1" /> Edit
                  </button>
                ) : (
                  <div>
                    <button
                      className="btn btn-sm btn-outline-secondary me-2"
                      onClick={() => {
                        setEditing(false);
                        setProfileForm({
                          name: user.name || "",
                          email: user.email || "",
                          phone: user.phone || "",
                        });
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={saveProfile}
                      disabled={savingProfile}
                    >
                      {savingProfile ? "Saving…" : "Save"}
                    </button>
                  </div>
                )}
              </div>

              {!editing ? (
                <div className="row g-3">
                  <div className="col-md-6">
                    <div className="small text-muted">Full name</div>
                    <div style={{ fontWeight: 600 }}>{user.name}</div>
                  </div>
                  <div className="col-md-6">
                    <div className="small text-muted">Email</div>
                    <div>{user.email}</div>
                  </div>
                  <div className="col-md-6">
                    <div className="small text-muted">Phone</div>
                    <div>{user.phone || "-"}</div>
                  </div>
                </div>
              ) : (
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label small">Full name</label>
                    <input
                      className="form-control"
                      value={profileForm.name}
                      onChange={(e) =>
                        setProfileForm((p) => ({ ...p, name: e.target.value }))
                      }
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small">Email</label>
                    <input
                      className="form-control"
                      value={profileForm.email}
                      disabled
                    />
                    <div className="small text-muted mt-1">
                      Email cannot be changed here.
                    </div>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small">Phone</label>
                    <input
                      className="form-control"
                      value={profileForm.phone}
                      onChange={(e) =>
                        setProfileForm((p) => ({ ...p, phone: e.target.value }))
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Orders */}
          {activeSection === "orders" && (
            <div className="card border-0 shadow-sm p-4 mb-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="mb-0">My Orders</h5>
                <button
                  className="btn btn-sm btn-outline-primary"
                  onClick={fetchOrders}
                >
                  <FaRedo className="me-2" /> Refresh
                </button>
              </div>

              {loadingOrders ? (
                <div className="text-center py-4">
                  <div className="spinner-border text-primary" />
                </div>
              ) : orders.length === 0 ? (
                <div className="text-center py-5 text-muted">
                  <FaBox size={36} className="mb-3" />
                  <p>No orders yet</p>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table table-hover align-middle">
                    <thead className="table-light">
                      <tr>
                        <th>ID</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th>Payment</th>
                        <th className="text-end">Total</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o._id}>
                          <td style={{ width: 110 }}>
                            #{String(o._id).slice(-8)}
                          </td>
                          <td>
                            {o.createdAt
                              ? new Date(o.createdAt).toLocaleString()
                              : "-"}
                          </td>
                          <td>
                            <span
                              className={`badge bg-${
                                o.status === "shipped"
                                  ? "success"
                                  : o.status === "cancelled"
                                  ? "danger"
                                  : "secondary"
                              }`}
                            >
                              {o.status || "Pending"}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`badge bg-${
                                o.paymentStatus === "approved"
                                  ? "success"
                                  : o.paymentStatus === "rejected"
                                  ? "danger"
                                  : "warning"
                              }`}
                            >
                              {o.paymentStatus || "Pending"}
                            </span>
                          </td>
                          <td className="text-end">
                            ₹{o.total ?? o.amount ?? 0}
                          </td>
                          <td className="text-end">
                            <div
                              style={{
                                display: "flex",
                                gap: 8,
                                justifyContent: "flex-end",
                              }}
                            >
                              <button
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => downloadInvoice(o)}
                                title="Download invoice"
                              >
                                <FaFilePdf />
                              </button>
                              <button
                                className="btn btn-sm btn-outline-primary"
                                onClick={() => setSelectedOrder(o)}
                              >
                                View
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Addresses */}
          {activeSection === "addresses" && (
            <div className="card border-0 shadow-sm p-4 mb-4">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h5 className="mb-0">Saved Addresses</h5>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={startAddAddress}
                  >
                    <FaPlus className="me-1" /> Add New
                  </button>
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => {
                      loadLocalDraft();
                      fetchAddresses();
                      setMessage({ type: "info", text: "Refreshed" });
                    }}
                  >
                    Refresh
                  </button>
                </div>
              </div>

              {localShippingDraft ? (
                <div className="mb-3">
                  <div className="alert alert-info p-3">
                    <div className="d-flex justify-content-between align-items-start">
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700 }}>
                          Unsaved shipping from checkout
                        </div>
                        <div className="small text-muted">
                          We found shipping details saved locally during
                          checkout. Save them as an address or discard.
                        </div>
                        <div className="mt-2">
                          <div style={{ fontWeight: 600 }}>
                            {localShippingDraft.fullName || ""}
                          </div>
                          <div className="small text-muted">
                            {[
                              localShippingDraft.addressLine1,
                              localShippingDraft.addressLine2,
                              [
                                localShippingDraft.city,
                                localShippingDraft.state,
                                localShippingDraft.pincode,
                              ]
                                .filter(Boolean)
                                .join(", "),
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </div>
                          <div className="small text-muted mt-1">
                            {localShippingDraft.phone ? (
                              <>📞 {localShippingDraft.phone} </>
                            ) : null}
                            {localShippingDraft.email ? (
                              <> • ✉️ {localShippingDraft.email}</>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div style={{ marginLeft: 12, textAlign: "right" }}>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 8,
                          }}
                        >
                          <button
                            className="btn btn-sm btn-success"
                            onClick={saveDraftAsAddress}
                          >
                            <FaSave className="me-1" /> Save draft as address
                          </button>
                          <button
                            className="btn btn-sm btn-outline-danger"
                            onClick={discardLocalDraft}
                          >
                            <FaBan className="me-1" /> Discard local draft
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {editingAddress && (
                <div className="mb-3">
                  <div className="card p-3">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <div style={{ fontWeight: 700 }}>
                        {editingAddress._id ? "Edit address" : "Add address"}
                      </div>
                      <div>
                        <button
                          className="btn btn-sm btn-outline-danger me-2"
                          onClick={cancelAddressEdit}
                        >
                          <FaTimes />
                        </button>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={saveAddress}
                          disabled={addressSaving}
                        >
                          {addressSaving ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </div>

                    <div className="row g-2">
                      <div className="col-12">
                        <input
                          className="form-control"
                          placeholder="Label (Home / Office)"
                          value={editingAddress.label || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              label: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-12">
                        <input
                          className="form-control"
                          placeholder="Address line 1"
                          value={editingAddress.line1 || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              line1: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-12">
                        <input
                          className="form-control"
                          placeholder="Address line 2 (optional)"
                          value={editingAddress.line2 || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              line2: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-md-6">
                        <input
                          className="form-control"
                          placeholder="City"
                          value={editingAddress.city || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              city: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-md-4">
                        <input
                          className="form-control"
                          placeholder="State"
                          value={editingAddress.state || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              state: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-md-2">
                        <input
                          className="form-control"
                          placeholder="Pincode"
                          value={editingAddress.pincode || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              pincode: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="col-12">
                        <input
                          className="form-control"
                          placeholder="Phone (optional)"
                          value={editingAddress.phone || ""}
                          onChange={(e) =>
                            setEditingAddress((s) => ({
                              ...s,
                              phone: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {loadingAddresses ? (
                <div className="text-center py-4">
                  <div className="spinner-border text-primary" />
                </div>
              ) : addresses.length === 0 ? (
                <div className="text-center py-5 text-muted">
                  <FaMapMarkerAlt size={36} className="mb-3" />
                  <p>No saved addresses yet</p>
                </div>
              ) : (
                <div className="row g-3">
                  {addresses.map((a) => (
                    <div key={a._id} className="col-12 col-md-6">
                      <div
                        className="border rounded-3 p-3 h-100"
                        style={{ background: "#fafafa" }}
                      >
                        <div className="d-flex justify-content-between align-items-start">
                          <div>
                            <div style={{ fontWeight: 700 }}>
                              {a.label || "Address"}
                            </div>
                            <div className="small text-muted">
                              {a.line1}, {a.line2 ? a.line2 + ", " : ""}{" "}
                              {a.city}, {a.state} - {a.pincode}
                            </div>
                            <div className="small text-muted mt-1">
                              <FaPhoneAlt size={12} className="me-1" />{" "}
                              {a.phone || "-"}
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            {a.primary && (
                              <span className="badge bg-primary mb-2">
                                Primary
                              </span>
                            )}
                            <div
                              className="d-flex flex-column"
                              style={{ gap: 6 }}
                            >
                              <button
                                className="btn btn-sm btn-outline-secondary"
                                onClick={() => startEditAddress(a)}
                              >
                                Edit
                              </button>
                              <button
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => deleteAddress(a)}
                              >
                                <FaTrash />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{ zIndex: 2200 }}
        >
          <div
            className="bg-dark position-absolute w-100 h-100"
            style={{ opacity: 0.5 }}
            onClick={() => setSelectedOrder(null)}
          />
          <div
            className="card p-4 shadow"
            style={{
              width: 920,
              maxHeight: "90vh",
              overflow: "auto",
              zIndex: 2250,
            }}
          >
            <div className="d-flex justify-content-between align-items-start">
              <div>
                <h5 className="fw-bold mb-1">Order #{selectedOrder._id}</h5>
                <div className="small text-muted">
                  {selectedOrder.createdAt
                    ? new Date(selectedOrder.createdAt).toLocaleString()
                    : ""}{" "}
                  • Status: <strong>{selectedOrder.status}</strong>
                </div>
              </div>
              <div>
                <button
                  className="btn btn-sm btn-outline-secondary me-2"
                  onClick={() => downloadInvoice(selectedOrder)}
                >
                  <FaFilePdf className="me-1" /> Invoice
                </button>
                <button
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setSelectedOrder(null)}
                >
                  Close
                </button>
              </div>
            </div>

            <hr />

            <div className="row g-3">
              <div className="col-md-7">
                <h6>Items</h6>
                {selectedOrder.items && selectedOrder.items.length > 0 ? (
                  selectedOrder.items.map((it, idx) => (
                    <div
                      key={it.id || it._id || idx}
                      className="d-flex align-items-center mb-2"
                    >
                      <div>
                        <div className="fw-bold small">
                          {it.name || it.title}
                        </div>
                        <div className="small text-muted">
                          Qty: {it.quantity || it.qty || 1} • ₹ {it.price}
                        </div>
                        {/* Show custom build details if present on item */}
                        {it.details && (
                          <div className="small text-muted mt-1">
                            <strong>Build:</strong>{" "}
                            {typeof it.details === "string"
                              ? it.details
                              : JSON.stringify(it.details)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-muted small">No items recorded</div>
                )}

                <hr />
                <h6>Shipping</h6>
                {selectedOrder.shipping ? (
                  <div className="small text-muted">
                    <div>
                      <strong>{selectedOrder.shipping.fullName}</strong>
                    </div>
                    <div>
                      {selectedOrder.shipping.addressLine1 ||
                        selectedOrder.shipping.line1}{" "}
                      {selectedOrder.shipping.addressLine2 || ""}
                    </div>
                    <div>
                      {[
                        selectedOrder.shipping.city,
                        selectedOrder.shipping.state,
                        selectedOrder.shipping.pincode,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </div>
                    <div>Phone: {selectedOrder.shipping.phone || "-"}</div>
                  </div>
                ) : (
                  <div className="text-muted small">No shipping info</div>
                )}
              </div>

              <div className="col-md-5">
                <h6>Order Summary</h6>
                {(() => {
                  const items = selectedOrder.items || [];
                  const subtotal = items.reduce(
                    (s, it) =>
                      s +
                      Number(it.price || 0) *
                        Number(it.quantity || it.qty || 1),
                    0
                  );
                  const shipping =
                    selectedOrder.shippingCost ||
                    selectedOrder.shipping?.shippingCost ||
                    0;
                  const discount =
                    selectedOrder.discount || selectedOrder.discountAmount || 0;
                  const gstAmount =
                    selectedOrder.gstAmount ??
                    selectedOrder.taxAmount ??
                    Math.round(
                      ((subtotal - discount) *
                        (selectedOrder.gstPercent ?? 18)) /
                        100
                    );
                  const total =
                    selectedOrder.total ??
                    selectedOrder.amount ??
                    Math.round(subtotal - discount + shipping + gstAmount);
                  return (
                    <>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Subtotal</div>
                        <div>₹{subtotal.toFixed(2)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Shipping</div>
                        <div>₹{Number(shipping).toFixed(2)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Discount</div>
                        <div>- ₹{Number(discount).toFixed(2)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">GST</div>
                        <div>₹{Number(gstAmount).toFixed(2)}</div>
                      </div>
                      <hr />
                      <div className="d-flex justify-content-between fw-bold fs-5">
                        <div>Total</div>
                        <div>₹{Number(total).toFixed(2)}</div>
                      </div>
                    </>
                  );
                })()}

                <hr />

                <div>
                  <div className="small text-muted mb-2">
                    Payment:{" "}
                    {selectedOrder.paymentMethod ||
                      selectedOrder.paymentType ||
                      "—"}
                  </div>
                  {selectedOrder.screenshotUrl && (
                    <>
                      <div className="small text-muted mb-1">
                        Payment screenshot
                      </div>
                      <img
                        src={selectedOrder.screenshotUrl}
                        alt="payment-screenshot"
                        style={{ width: "100%", borderRadius: 6 }}
                      />
                    </>
                  )}
                </div>

                <div className="mt-3 d-grid gap-2">
                  <button
                    className="btn btn-success"
                    onClick={() => {
                      /* reorder could be implemented via CartContext */ alert(
                        "Reorder not implemented in this demo"
                      );
                    }}
                  >
                    Reorder
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

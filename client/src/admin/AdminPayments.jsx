// client/src/admin/AdminPayments.jsx
import { useCallback, useEffect, useState } from "react";
import api from "../api";
import socket, { ensureConnected, joinAdmin } from "../socket";
import AdminLayout from "./AdminLayout";

function StatusBadge({ status }) {
  const s = String(status || "pending").toLowerCase();
  const cls =
    s === "approved"
      ? "badge bg-success"
      : s === "rejected"
      ? "badge bg-danger"
      : "badge bg-secondary";
  return <span className={cls}>{s.toUpperCase()}</span>;
}

const API_BASE =
  import.meta.env.VITE_API_BASE ||
  import.meta.env.VITE_API_URL ||
  "http://localhost:3001";
const PLACEHOLDER_IMG = "/placeholder.png"; // put a small placeholder in public/

export default function AdminPayments() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState({}); // map paymentId -> bool

  // lightbox state
  const [lightbox, setLightbox] = useState({ open: false, src: null });

  // connection / admin join state for UI
  const [socketConnected, setSocketConnected] = useState(
    !!(socket && socket.connected)
  );
  const [adminJoined, setAdminJoined] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/payments");
      setPayments(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.warn("Failed to load payments", err);
      setPayments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRealtimePaymentChanged = useCallback(
    (payload) => {
      if (!payload) return;
      const incoming = payload.payment || payload;
      if (!incoming || !incoming._id) {
        load();
        return;
      }

      setPayments((prev) => {
        const idx = prev.findIndex(
          (p) => String(p._id) === String(incoming._id)
        );
        if (idx === -1) return [incoming, ...prev];
        const next = prev.slice();
        next[idx] = { ...next[idx], ...incoming };
        return next;
      });

      setUpdating((u) => {
        const id = String(incoming._id);
        if (!u[id]) return u;
        const next = { ...u };
        delete next[id];
        return next;
      });
    },
    [load]
  );

  const handlePaymentUpdated = useCallback(
    (payload) => {
      if (!payload) return;
      const incoming = payload.payment || payload;
      if (!incoming || !incoming._id) return;
      handleRealtimePaymentChanged({ payment: incoming });
    },
    [handleRealtimePaymentChanged]
  );

  useEffect(() => {
    load();
    try {
      ensureConnected();
    } catch {}

    const attemptJoinAdmin = () => {
      try {
        const token = localStorage.getItem("token");
        if (token) joinAdmin(token);
      } catch (e) {
        console.warn("joinAdmin attempt failed", e);
      }
    };

    const onConnect = () => {
      setSocketConnected(true);
      attemptJoinAdmin();
    };
    const onDisconnect = () => {
      setSocketConnected(false);
      setAdminJoined(false);
    };

    const onJoinAdminOk = () => setAdminJoined(true);
    const onJoinAdminFailed = (info) => {
      setAdminJoined(false);
      console.warn("joinAdmin failed", info);
    };

    try {
      socket.on("connect", onConnect);
      socket.on("disconnect", onDisconnect);
      socket.on("admin:payment:changed", handleRealtimePaymentChanged);
      socket.on("payment:updated", handlePaymentUpdated);
      socket.on("joinAdmin:ok", onJoinAdminOk);
      socket.on("joinAdmin:failed", onJoinAdminFailed);
    } catch (e) {
      console.warn("socket.on failed", e);
    }

    attemptJoinAdmin();

    return () => {
      try {
        socket.off("connect", onConnect);
        socket.off("disconnect", onDisconnect);
        socket.off("admin:payment:changed", handleRealtimePaymentChanged);
        socket.off("payment:updated", handlePaymentUpdated);
        socket.off("joinAdmin:ok", onJoinAdminOk);
        socket.off("joinAdmin:failed", onJoinAdminFailed);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, handleRealtimePaymentChanged, handlePaymentUpdated]);

  const setStatus = async (p, status) => {
    if (!p || !p._id) return;
    const id = String(p._id);
    if (!adminJoined) {
      console.warn("Not joined to admins room — calling API anyway.");
    }
    setUpdating((u) => ({ ...u, [id]: true }));
    setPayments((prev) =>
      prev.map((it) => (String(it._id) === id ? { ...it, status } : it))
    );

    try {
      await api.post(`/api/admin/payments/${id}/status`, { status });
    } catch (err) {
      console.error("Failed to update payment status", err);
      alert("Failed to update payment — changes may not have been saved.");
      try {
        await load();
      } catch {}
    } finally {
      setUpdating((u) => {
        const next = { ...u };
        delete next[id];
        return next;
      });
    }
  };

  // Resolve screenshot URL (absolute or server-relative)
  const resolveScreenshotUrl = (raw) => {
    if (!raw) return null;
    try {
      const s = String(raw || "");
      if (/^https?:\/\//i.test(s)) return s;
      const pathPart = s.startsWith("/") ? s : `/${s}`;
      return `${API_BASE}${pathPart}`;
    } catch {
      return null;
    }
  };

  // Lightbox helpers
  const openLightbox = (src) => {
    if (!src) return;
    setLightbox({ open: true, src });
    // add escape key listener
    const esc = (e) => {
      if (e.key === "Escape") setLightbox({ open: false, src: null });
    };
    window.addEventListener("keydown", esc, { once: true });
  };
  const closeLightbox = () => setLightbox({ open: false, src: null });

  return (
    <AdminLayout>
      <div className="card p-3">
        <div className="d-flex justify-content-between mb-3">
          <h5 className="mb-0">Payments</h5>
          <div>
            <button
              className="btn btn-sm btn-outline-primary me-2"
              onClick={load}
              aria-label="Refresh payments"
            >
              Refresh
            </button>

            <button
              className={`btn btn-sm ${
                socketConnected
                  ? "btn-outline-success"
                  : "btn-outline-secondary"
              }`}
              onClick={() => {
                try {
                  const token = localStorage.getItem("token");
                  if (token) joinAdmin(token);
                  else ensureConnected();
                } catch {}
              }}
              title={
                adminJoined
                  ? "Connected as admin"
                  : socketConnected
                  ? "Socket connected — click to (re)join admin room"
                  : "Socket disconnected — click to connect"
              }
            >
              Socket:{" "}
              {socketConnected
                ? adminJoined
                  ? "Admin"
                  : "Connected"
                : "Disconnected"}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border" role="status" aria-hidden="true" />
          </div>
        ) : payments.length === 0 ? (
          <div className="text-center text-muted py-4">
            No payment verifications
          </div>
        ) : (
          <div className="row g-3">
            {payments.map((p) => {
              const raw = p.screenshotUrl || p.screenshot || p.image || null;
              const screenshot = resolveScreenshotUrl(raw);

              // detect COD-like payments (server may store this in `method` or `paymentMethod`)
              const method =
                (p.method || p.paymentMethod || "").toString().toLowerCase() ||
                null;
              const isCod =
                method === "cod" || method === "cash" || method === "cod_pay";

              const userEmail =
                p.userEmail ||
                (p.user && (p.user.email || p.userEmail)) ||
                p.email ||
                "Unknown";
              const status = p.status || "pending";
              const isUpdating = !!updating[String(p._id)];

              return (
                <div key={p._id} className="col-md-6">
                  <div className="card p-3 h-100 d-flex flex-column">
                    <div className="d-flex justify-content-between align-items-start mb-2">
                      <div>
                        <div className="fw-semibold">
                          Order #{p.orderId || p.order}
                        </div>
                        <div className="small text-muted">
                          From: {userEmail}
                        </div>
                      </div>
                      <div className="text-end">
                        <StatusBadge status={status} />
                        <div className="small text-muted">
                          {p.updatedAt
                            ? new Date(p.updatedAt).toLocaleString()
                            : ""}
                        </div>
                      </div>
                    </div>

                    <div className="my-2 flex-grow-1 d-flex align-items-start">
                      {screenshot ? (
                        // show screenshot preview (clickable)
                        <div
                          style={{
                            display: "inline-block",
                            width: 200,
                            height: 140,
                            borderRadius: 8,
                            overflow: "hidden",
                            boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
                            cursor: "pointer",
                          }}
                          onClick={() => openLightbox(screenshot)}
                          title="Click to preview"
                        >
                          <img
                            src={screenshot}
                            alt={`payment-${p._id}`}
                            onError={(e) => {
                              try {
                                e.target.onerror = null;
                                e.target.src = PLACEHOLDER_IMG;
                              } catch {}
                            }}
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        </div>
                      ) : isCod ? (
                        // show a nicer COD card when no screenshot is present
                        <div
                          style={{
                            display: "inline-flex",
                            width: 200,
                            height: 140,
                            borderRadius: 8,
                            overflow: "hidden",
                            boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "#f8f9fa",
                            padding: 12,
                            textAlign: "center",
                          }}
                          title="Cash on Delivery — no screenshot required"
                        >
                          <div>
                            <div
                              style={{
                                fontSize: 20,
                                fontWeight: 600,
                                marginBottom: 8,
                              }}
                            >
                              Cash on Delivery
                            </div>
                            <div className="small text-muted">
                              No screenshot required
                            </div>
                            <div style={{ marginTop: 8 }}>
                              <span className="badge bg-info text-dark">
                                COD
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            display: "inline-block",
                            width: 200,
                            height: 140,
                            borderRadius: 8,
                            overflow: "hidden",
                            boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
                            alignItems: "center",
                            justifyContent: "center",
                            background: "#fff",
                            padding: 12,
                          }}
                        >
                          <div className="text-muted">No screenshot</div>
                        </div>
                      )}

                      {/* meta on the right */}
                      <div
                        style={{ marginLeft: 16 }}
                        className="small text-muted"
                      >
                        <div>Amount: ₹ {p.amount || "—"}</div>
                        <div className="mt-2">
                          Method:{" "}
                          {(p.method || p.paymentMethod || "—").toString()}
                        </div>
                        {isCod && (
                          <div className="mt-2">
                            <small className="text-muted">
                              COD order — appears here so admin can track and
                              mark status.
                            </small>
                          </div>
                        )}
                        {p.note && (
                          <div className="mt-2">
                            <strong className="small">Note:</strong>{" "}
                            <span className="small text-muted">{p.note}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="d-flex justify-content-end gap-2 mt-3">
                      <button
                        className="btn btn-sm btn-success"
                        onClick={() => setStatus(p, "approved")}
                        disabled={isUpdating || status === "approved"}
                        aria-disabled={isUpdating || status === "approved"}
                        aria-label={`Approve payment for order ${p.orderId}`}
                      >
                        {isUpdating && status !== "approved"
                          ? "Updating..."
                          : "Approve"}
                      </button>
                      <button
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => setStatus(p, "rejected")}
                        disabled={isUpdating || status === "rejected"}
                        aria-disabled={isUpdating || status === "rejected"}
                        aria-label={`Reject payment for order ${p.orderId}`}
                      >
                        {isUpdating && status !== "rejected"
                          ? "Updating..."
                          : "Reject"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lightbox modal */}
      {lightbox.open && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={closeLightbox}
          style={{
            position: "fixed",
            zIndex: 1100,
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              maxWidth: "90vw",
              maxHeight: "90vh",
              borderRadius: 10,
              overflow: "hidden",
              background: "#fff",
              padding: 12,
              boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
            }}
          >
            <button
              onClick={closeLightbox}
              aria-label="Close preview"
              className="btn btn-sm btn-outline-secondary"
              style={{
                position: "absolute",
                right: 8,
                top: 8,
                zIndex: 5,
              }}
            >
              Close
            </button>
            <img
              src={lightbox.src}
              alt="payment preview"
              style={{
                display: "block",
                maxWidth: "calc(90vw - 24px)",
                maxHeight: "calc(90vh - 24px)",
                objectFit: "contain",
              }}
              onError={(e) => {
                try {
                  e.target.onerror = null;
                  e.target.src = PLACEHOLDER_IMG;
                } catch {}
              }}
            />
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

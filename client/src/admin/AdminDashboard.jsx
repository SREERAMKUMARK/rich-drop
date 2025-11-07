// client/src/admin/AdminDashboard.jsx
import { useEffect, useRef, useState } from "react";
import {
  FaBolt,
  FaBoxOpen,
  FaDownload,
  FaEnvelopeOpenText,
  FaSyncAlt,
  FaUsers,
} from "react-icons/fa";
import api from "../api";
import socket, { joinAdmin } from "../socket";
import AdminLayout from "./AdminLayout";

function StatCard({ icon, label, value, className }) {
  return (
    <div className={`card ${className || ""} shadow-sm border-0`}>
      <div className="card-body d-flex align-items-center gap-3">
        <div
          style={{
            fontSize: 22,
            width: 48,
            height: 48,
            display: "grid",
            placeItems: "center",
            borderRadius: 10,
            background: "#f4f6fb",
          }}
        >
          {icon}
        </div>
        <div>
          <div className="small text-muted">{label}</div>
          <div className="h5 mb-0">{value ?? "—"}</div>
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalOrders: 0,
    totalRevenue: 0,
    pendingPayments: 0,
    pendingRequests: 0,
  });
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState(null);

  const [activities, setActivities] = useState([]);
  const activitiesRef = useRef([]);
  activitiesRef.current = activities;
  const MAX_ACTIVITIES = 100;

  const [connected, setConnected] = useState(false);
  const [joinedAdmin, setJoinedAdmin] = useState(false);

  // helper - push activity
  function pushActivity(item) {
    const next = [item, ...activitiesRef.current].slice(0, MAX_ACTIVITIES);
    setActivities(next);
  }

  // fetch admin stats
  const loadStats = async (opts = { silent: false }) => {
    if (!opts.silent) {
      setLoading(true);
      setStatsError(null);
    }
    try {
      const res = await api.get("/api/admin/stats");
      const body = res?.data || {};
      setStats({
        totalUsers: body.totalUsers ?? body.total_users ?? 0,
        totalOrders: body.totalOrders ?? body.total_orders ?? 0,
        totalRevenue: body.revenue ?? body.totalRevenue ?? 0,
        pendingPayments: body.pendingPayments ?? body.pending_payments ?? 0,
        pendingRequests: body.pendingRequests ?? 0,
      });
    } catch (err) {
      console.warn("Failed to load admin stats", err);
      setStatsError(
        err?.response?.data?.error || err.message || "Failed to load stats"
      );
      pushActivity({
        type: "system",
        text: `Failed to load stats: ${err?.response?.status || err?.message}`,
        ts: Date.now(),
      });
    } finally {
      setLoading(false);
    }
  };

  // initialize realtime listeners
  useEffect(() => {
    loadStats();

    // ensure socket is connected
    try {
      if (!socket.connected) socket.connect();
    } catch (err) {
      console.warn("Socket connect failed:", err);
    }

    const onConnect = () => {
      setConnected(true);
      pushActivity({
        type: "system",
        text: "Socket connected",
        ts: Date.now(),
      });
    };
    const onDisconnect = (reason) => {
      setConnected(false);
      setJoinedAdmin(false);
      pushActivity({
        type: "system",
        text: `Socket disconnected (${reason})`,
        ts: Date.now(),
      });
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    // admin join responses
    const onJoinOk = () => {
      setJoinedAdmin(true);
      pushActivity({
        type: "system",
        text: "Realtime: JOINED (admins)",
        ts: Date.now(),
      });
    };
    const onJoinFailed = (payload) => {
      setJoinedAdmin(false);
      pushActivity({
        type: "system",
        text: `Join admin failed: ${payload?.reason || "unknown"}`,
        ts: Date.now(),
      });
    };

    socket.on("joinAdmin:ok", onJoinOk);
    socket.on("joinAdmin:failed", onJoinFailed);

    // realtime events
    socket.on("admin:update", (payload) => {
      setStats((s) => ({ ...s, ...(payload || {}) }));
      pushActivity({
        type: "update",
        text: `Admin stats updated`,
        ts: Date.now(),
        payload,
      });
    });

    socket.on("admin:product:changed", (payload) => {
      pushActivity({
        type: "product",
        text: `Product ${payload?.action || "changed"}: ${
          payload?.product?.name || payload?.product?._id
        }`,
        ts: Date.now(),
        payload,
      });
    });

    socket.on("order:created", (payload) => {
      pushActivity({
        type: "order",
        text: `Order created: ${payload?.orderId || payload?._id}`,
        ts: Date.now(),
        payload,
      });
      // update counters optimistically
      try {
        const amount = Number(payload?.amount || payload?.total || 0);
        setStats((s) => ({
          ...s,
          totalOrders: (Number(s.totalOrders) || 0) + 1,
          totalRevenue:
            (Number(s.totalRevenue) || 0) + (isNaN(amount) ? 0 : amount),
        }));
      } catch {}
    });

    socket.on("order:updated", (payload) => {
      pushActivity({
        type: "order",
        text: `Order updated: ${payload?.orderId || payload?._id} — ${
          payload?.status || "?"
        }`,
        ts: Date.now(),
        payload,
      });
    });

    socket.on("payment:updated", (payload) => {
      pushActivity({
        type: "payment",
        text: `Payment updated: ${payload?.orderId || payload?.id} — ${
          payload?.status
        }`,
        ts: Date.now(),
        payload,
      });
      if (typeof payload?.pendingPayments !== "undefined") {
        setStats((s) => ({
          ...s,
          pendingPayments: Number(payload.pendingPayments),
        }));
      }
    });

    // ----- REQUESTS: listen to both admin-scoped and public events -----
    // admin-specific (if server emits admin:request:created/admin:request:updated)
    socket.on("admin:request:created", (req) => {
      pushActivity({
        type: "request",
        text: `New customer request from ${req?.name || "Unknown"} (${
          req?.email || "No email"
        })`,
        ts: Date.now(),
        payload: req,
      });
      setStats((s) => ({
        ...s,
        pendingRequests: (s.pendingRequests || 0) + 1,
      }));
    });

    socket.on("admin:request:updated", (req) => {
      pushActivity({
        type: "request",
        text: `Request updated (${req?.status || "?"}) from ${
          req?.name || "Unknown"
        }`,
        ts: Date.now(),
        payload: req,
      });
      if (req?.status === "resolved" || req?.status === "closed") {
        setStats((s) => ({
          ...s,
          pendingRequests: Math.max((s.pendingRequests || 1) - 1, 0),
        }));
      }
    });

    // public events (server currently emits request:new and request:update)
    const onRequestCreated = (req) => {
      pushActivity({
        type: "request",
        text: `New customer request from ${req?.name || "Unknown"} (${
          req?.email || "No email"
        })`,
        ts: Date.now(),
        payload: req,
      });
      setStats((s) => ({
        ...s,
        pendingRequests: (s.pendingRequests || 0) + 1,
      }));
    };

    const onRequestUpdated = (req) => {
      pushActivity({
        type: "request",
        text: `Request updated (${req?.status || "?"}) from ${
          req?.name || "Unknown"
        }`,
        ts: Date.now(),
        payload: req,
      });
      if (req?.status === "resolved" || req?.status === "closed") {
        setStats((s) => ({
          ...s,
          pendingRequests: Math.max((s.pendingRequests || 1) - 1, 0),
        }));
      }
    };

    socket.on("request:new", onRequestCreated);
    socket.on("request:update", onRequestUpdated);

    // cleanup
    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("joinAdmin:ok", onJoinOk);
      socket.off("joinAdmin:failed", onJoinFailed);
      socket.off("admin:update");
      socket.off("admin:product:changed");
      socket.off("order:created");
      socket.off("order:updated");
      socket.off("payment:updated");
      socket.off("admin:request:created");
      socket.off("admin:request:updated");
      socket.off("request:new", onRequestCreated);
      socket.off("request:update", onRequestUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // manual force-join (reads token cookie if available or accepts paste)
  const forceJoin = (token) => {
    const cookieName = import.meta.env.VITE_COOKIE_NAME || "token";
    try {
      // If token provided, use it; otherwise attempt to read cookie (best-effort)
      if (token) {
        joinAdmin(token);
        pushActivity({
          type: "system",
          text: "Attempting admin join (manual token)",
          ts: Date.now(),
        });
        return;
      }
      // best-effort cookie read (may be httpOnly -> null)
      const match = document.cookie.match(
        new RegExp("(^| )" + cookieName + "=([^;]+)")
      );
      const cookieToken = match ? decodeURIComponent(match[2]) : null;
      if (!cookieToken) {
        pushActivity({
          type: "system",
          text: "No readable cookie token (cookie may be httpOnly). Use server-side join.",
          ts: Date.now(),
        });
        return;
      }
      joinAdmin(cookieToken);
      pushActivity({
        type: "system",
        text: "Attempting admin join (cookie token)",
        ts: Date.now(),
      });
    } catch (err) {
      console.warn("forceJoin error", err);
      pushActivity({
        type: "system",
        text: "Force join error",
        ts: Date.now(),
      });
    }
  };

  // clear activity
  const clearActivity = () => setActivities([]);

  return (
    <AdminLayout>
      <div className="container-fluid">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div>
            <h3 className="mb-0">Welcome back, Admin</h3>
            <small className="text-muted">
              Realtime insights & quick actions
            </small>
          </div>

          <div className="d-flex align-items-center gap-2">
            <div
              className={`badge ${
                connected ? "bg-success" : "bg-secondary"
              } py-2 px-3`}
            >
              {connected ? "Realtime: Connected" : "Realtime: Disconnected"}
            </div>
            <button
              className="btn btn-sm btn-outline-primary"
              onClick={() => forceJoin()}
            >
              Force Join
            </button>
            <button
              className="btn btn-sm btn-outline-secondary"
              onClick={() => loadStats()}
            >
              <FaSyncAlt /> Refresh
            </button>
          </div>
        </div>

        {/* Top stat cards */}
        <div className="row g-3 mb-4">
          <div className="col-sm-6 col-md-3">
            <StatCard
              icon={<FaUsers />}
              label="Users"
              value={loading ? "…" : stats.totalUsers}
            />
          </div>
          <div className="col-sm-6 col-md-3">
            <StatCard
              icon={<FaBoxOpen />}
              label="Orders"
              value={loading ? "…" : stats.totalOrders}
            />
          </div>
          <div className="col-sm-6 col-md-3">
            <StatCard
              icon={<FaDownload />}
              label="Revenue"
              value={loading ? "…" : `₹ ${stats.totalRevenue || 0}`}
            />
          </div>
          <div className="col-sm-6 col-md-3">
            <StatCard
              icon={<FaBolt />}
              label="Pending Payments"
              value={loading ? "…" : stats.pendingPayments}
            />
          </div>
          <div className="col-sm-6 col-md-3">
            <StatCard
              icon={<FaEnvelopeOpenText />}
              label="Customer Requests"
              value={loading ? "…" : stats.pendingRequests}
            />
          </div>
        </div>

        {/* Stats error */}
        {statsError && (
          <div className="alert alert-warning">
            <strong>Stats not available:</strong> {String(statsError)}{" "}
            <button className="btn btn-sm btn-link" onClick={() => loadStats()}>
              Retry
            </button>
          </div>
        )}

        <div className="row g-3">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-3">
              <div className="card-header d-flex justify-content-between align-items-center">
                <div>
                  <strong>Activity</strong>
                  <div className="text-muted small">Latest realtime events</div>
                </div>
                <div>
                  <button
                    className="btn btn-sm btn-light me-2"
                    onClick={clearActivity}
                  >
                    Clear
                  </button>
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => {
                      // export as JSON
                      const blob = new Blob(
                        [JSON.stringify(activitiesRef.current, null, 2)],
                        {
                          type: "application/json",
                        }
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `activity_${Date.now()}.json`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    Export
                  </button>
                </div>
              </div>

              <div
                style={{ maxHeight: 320, overflow: "auto" }}
                className="card-body"
              >
                {activities.length === 0 ? (
                  <div className="text-muted">No recent activity yet.</div>
                ) : (
                  <ul className="list-unstyled mb-0">
                    {activities.map((a, idx) => (
                      <li key={a.ts + "-" + idx} className="border-bottom py-2">
                        <div className="d-flex justify-content-between align-items-start">
                          <div>
                            <div className="small text-muted">
                              {new Date(a.ts).toLocaleString()}
                            </div>
                            <div className="mt-1">{a.text}</div>
                          </div>
                          <div className="text-end">
                            <span className="badge bg-light text-muted">
                              {a.type}
                            </span>
                          </div>
                        </div>
                        {a.payload && (
                          <pre
                            style={{
                              marginTop: 8,
                              fontSize: 12,
                              color: "#444",
                            }}
                          >
                            {JSON.stringify(a.payload, null, 2)}
                          </pre>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="card shadow-sm p-3">
              <h6 className="mb-3">Quick actions</h6>
              <div className="d-flex gap-2 flex-wrap">
                <button className="btn btn-primary">Create product</button>
                <button className="btn btn-outline-primary">
                  Export orders
                </button>
                <button className="btn btn-outline-secondary">
                  View reports
                </button>
                <button className="btn btn-outline-danger">
                  Resolve payments
                </button>
              </div>
              <div className="text-muted small mt-3">
                Tip: use the product editor to create products — changes will
                appear live on users' browsers.
              </div>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card shadow-sm p-3 mb-3">
              <h6 className="mb-2">Realtime status</h6>
              <div className="small text-muted mb-2">Socket ID</div>
              <div className="text-monospace small">{socket.id || "—"}</div>
              <hr />
              <div className="small text-muted mb-2">Joined admin room</div>
              <div>
                {joinedAdmin ? (
                  <span className="badge bg-success">Yes</span>
                ) : (
                  <span className="badge bg-secondary">No</span>
                )}
              </div>
              <div className="mt-3 small text-muted">
                If you see "No" and cookie is httpOnly, the server usually
                auto-joins on handshake — use Force Join only if cookie is
                readable.
              </div>
            </div>

            <div className="card shadow-sm p-3">
              <h6 className="mb-2">Recent errors</h6>
              <div className="text-muted small">
                Console / network errors will appear here for quick debugging.
              </div>
              <div className="mt-2">
                <small className="text-muted">No recent errors captured.</small>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

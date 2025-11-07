// client/src/admin/AdminRequestsPage.jsx
import { useEffect, useRef, useState } from "react";
import {
  FaBell,
  FaCheckCircle,
  FaClock,
  FaCopy,
  FaPhone,
  FaSyncAlt,
  FaTimes,
  FaTools,
} from "react-icons/fa";
import api from "../api"; // your axios wrapper
import socket from "../socket"; // existing client socket instance

const STATUS_MAP = {
  pending: { color: "warning", label: "Pending", icon: <FaClock /> },
  "in-progress": { color: "info", label: "In Progress", icon: <FaTools /> },
  resolved: { color: "success", label: "Resolved", icon: <FaCheckCircle /> },
};

function StatusBadgeSimple({ status }) {
  const info = STATUS_MAP[status] || {
    color: "secondary",
    label: status || "unknown",
    icon: <FaClock />,
  };
  return (
    <span
      className={`badge bg-${info.color} text-capitalize`}
      style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
    >
      <span style={{ display: "inline-flex" }}>{info.icon}</span>
      <span>{info.label}</span>
    </span>
  );
}

/** Normalize phone field from a request doc */
function extractPhone(doc) {
  if (!doc) return null;
  const cand =
    doc.phone ||
    doc.contact ||
    doc.phoneNumber ||
    doc.customerPhone ||
    doc.mobile ||
    doc.tel;
  if (cand) return String(cand).trim();
  // sometimes phone present inside nested structures
  if (doc.meta && (doc.meta.phone || doc.meta.mobile))
    return String(doc.meta.phone || doc.meta.mobile);
  return null;
}

export default function AdminRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newRequestPopup, setNewRequestPopup] = useState(null);
  const [error, setError] = useState(null);

  const [selected, setSelected] = useState(null);
  const popupTimer = useRef(null);

  // load list
  const loadRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get("/api/requests");
      // server returns { items, meta } or array -> normalize
      const items = Array.isArray(res?.data)
        ? res.data
        : res?.data?.items || [];
      setRequests(items);
    } catch (err) {
      console.error("loadRequests", err);
      setError(
        err?.response?.data?.error || err.message || "Failed to load requests"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();

    if (socket && socket.on) {
      socket.on("request:new", onRequestNew);
      socket.on("request:update", onRequestUpdate);
    }

    return () => {
      if (socket && socket.off) {
        socket.off("request:new", onRequestNew);
        socket.off("request:update", onRequestUpdate);
      }
      if (popupTimer.current) clearTimeout(popupTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onRequestNew(req) {
    try {
      if (!req) return;
      // prepend to list
      setRequests((prev) => [req, ...prev]);
      setNewRequestPopup(req);
      if (popupTimer.current) clearTimeout(popupTimer.current);
      popupTimer.current = setTimeout(() => setNewRequestPopup(null), 4000);

      // optional: play a short notification sound (file optional)
      try {
        const a = new Audio("/sounds/notification.mp3");
        a?.play?.().catch(() => {});
      } catch {}
    } catch (e) {
      console.warn("onRequestNew error", e);
    }
  }

  function onRequestUpdate(updated) {
    try {
      if (!updated) return;
      setRequests((prev) =>
        prev.map((r) => (String(r._id) === String(updated._id) ? updated : r))
      );
      if (selected && String(selected._id) === String(updated._id))
        setSelected(updated);
    } catch (e) {
      console.warn("onRequestUpdate error", e);
    }
  }

  const updateStatus = async (id, status) => {
    try {
      // optimistic UI
      setRequests((prev) =>
        prev.map((r) => (String(r._id) === String(id) ? { ...r, status } : r))
      );
      await api.put(`/api/requests/${id}/status`, { status }).catch(() => {});
      // server emits request:update which will reconcile
    } catch (err) {
      console.error("updateStatus", err);
      await loadRequests();
    }
  };

  const openDetails = (req) => {
    setSelected(req);
    (async () => {
      try {
        const res = await api.get(`/api/requests/${req._id}`);
        if (res?.data) setSelected(res.data);
      } catch (err) {
        // ignore — show cached
      }
    })();
  };

  const closeModal = () => setSelected(null);

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      // quick visual feedback could be added, but keeping it simple
    } catch (e) {
      console.warn("copy failed", e);
    }
  };

  return (
    <div className="container py-4">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h3 className="fw-bold text-primary mb-0">📬 Customer Requests</h3>
          <small className="text-muted">
            Realtime — incoming requests appear instantly
          </small>
        </div>

        <div className="d-flex align-items-center gap-2">
          <button
            className="btn btn-outline-primary btn-sm"
            onClick={loadRequests}
          >
            <FaSyncAlt className="me-2" /> Refresh
          </button>
        </div>
      </div>

      {newRequestPopup && (
        <div
          className="position-fixed top-0 end-0 m-3 alert alert-success shadow-lg d-flex align-items-center"
          style={{ zIndex: 9999, minWidth: 320 }}
        >
          <div className="me-2">
            <FaBell />
          </div>
          <div style={{ flex: 1 }}>
            <div className="small text-muted">New request</div>
            <div className="fw-semibold">
              {newRequestPopup.name || "Unknown"} —{" "}
              {newRequestPopup.type || "request"}
            </div>
            <div className="small text-truncate">{newRequestPopup.message}</div>
          </div>
          <button
            className="btn btn-sm btn-light ms-2"
            onClick={() => setNewRequestPopup(null)}
            title="dismiss"
          >
            <FaTimes />
          </button>
        </div>
      )}

      {error && <div className="alert alert-danger">{String(error)}</div>}

      <div className="card shadow-sm">
        <div className="card-body p-0">
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-primary" role="status" />
            </div>
          ) : requests.length === 0 ? (
            <div className="text-center text-muted py-4">No requests yet.</div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Customer</th>
                    <th>Type</th>
                    <th>Message</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ width: 180 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => {
                    const phone = extractPhone(r);
                    return (
                      <tr key={r._id}>
                        <td style={{ minWidth: 180 }}>
                          <div className="fw-semibold">{r.name || "—"}</div>
                          <div className="small text-muted">
                            {r.email || (phone ? <>{phone}</> : "—")}
                          </div>
                        </td>
                        <td className="text-capitalize">
                          {r.type || "general"}
                        </td>
                        <td
                          style={{
                            maxWidth: 400,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {r.message}
                        </td>
                        <td>
                          <StatusBadgeSimple status={r.status} />
                        </td>
                        <td>
                          {r.createdAt
                            ? new Date(r.createdAt).toLocaleString()
                            : "-"}
                        </td>
                        <td>
                          <div className="d-flex gap-2">
                            <button
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => openDetails(r)}
                            >
                              View
                            </button>
                            <select
                              className="form-select form-select-sm"
                              value={r.status || "pending"}
                              onChange={(e) =>
                                updateStatus(r._id, e.target.value)
                              }
                            >
                              <option value="pending">Pending</option>
                              <option value="in-progress">In Progress</option>
                              <option value="resolved">Resolved</option>
                            </select>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Details Modal (phone prominently shown) */}
      {selected && (
        <div
          className="modal d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          style={{ background: "rgba(0,0,0,0.35)", zIndex: 2000 }}
          onClick={closeModal}
        >
          <div
            className="modal-dialog modal-lg modal-dialog-centered"
            role="document"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Request Details</h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={closeModal}
                  aria-label="Close"
                />
              </div>

              <div className="modal-body">
                <div className="row g-3">
                  <div className="col-md-9">
                    <h6 className="mb-1">{selected.name || "Unnamed"}</h6>
                    <div className="small text-muted mb-2">
                      {selected.email && <span>{selected.email} • </span>}
                      {/* Phone: use extractPhone to find it in various fields */}
                      {extractPhone(selected) && (
                        <>
                          <FaPhone style={{ marginRight: 6 }} />
                          <a
                            href={`tel:${extractPhone(selected)}`}
                            style={{ textDecoration: "none" }}
                          >
                            {extractPhone(selected)}
                          </a>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary ms-2"
                            onClick={() =>
                              copyToClipboard(extractPhone(selected))
                            }
                            title="Copy phone"
                            style={{ verticalAlign: "middle" }}
                          >
                            <FaCopy />
                          </button>
                          <> • </>
                        </>
                      )}
                      <span>{selected.type || "General request"}</span>
                    </div>

                    <div className="mb-3">
                      <strong>Message</strong>
                      <p className="mb-0">{selected.message || "-"}</p>
                    </div>

                    {/* Internal Notes and Replies intentionally removed from modal UI */}
                  </div>

                  <div className="col-md-3">
                    <div className="card border-0 shadow-sm p-3">
                      <div className="small text-muted">Created</div>
                      <div className="mb-2">
                        {selected.createdAt
                          ? new Date(selected.createdAt).toLocaleString()
                          : "-"}
                      </div>

                      <div className="small text-muted">Current status</div>
                      <div className="mb-3">
                        <StatusBadgeSimple status={selected.status} />
                      </div>

                      <hr />

                      <div className="small text-muted">Meta</div>
                      <div className="mt-2 small">
                        <div>Source: {selected.source || "web"}</div>
                        <div>IP: {selected.ip || "-"}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button className="btn btn-secondary" onClick={closeModal}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

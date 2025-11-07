// client/src/ServiceRequestDetailPage.jsx
import { useEffect, useRef, useState } from "react";
import {
  FaArrowLeft,
  FaCheckCircle,
  FaClock,
  FaCopy,
  FaPaperPlane,
  FaPhone,
  FaStickyNote,
  FaTools,
} from "react-icons/fa";
import { useNavigate, useParams } from "react-router-dom";
import api from "./api";
import socket, { ensureConnected } from "./socket";

/**
 * ServiceRequestDetailPage
 * - Clean modern modal-like page (no external modal dependency)
 * - Prominent phone display with tel: link and copy button
 * - Status shown as plain text (no colored badge)
 */

const STATUS_MAP = {
  pending: { label: "Pending", icon: <FaClock /> },
  "in-progress": { label: "In Progress", icon: <FaTools /> },
  resolved: { label: "Resolved", icon: <FaCheckCircle /> },
};

function StatusText({ status }) {
  const info = STATUS_MAP[status] || { label: status || "Unknown" };
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        fontWeight: 600,
      }}
    >
      {info.icon} <span>{info.label}</span>
    </div>
  );
}

function tryPhone(doc) {
  if (!doc) return null;
  return (
    (doc.phone || doc.contact || doc.phoneNumber || doc.mobile || doc.tel || "")
      .toString()
      .trim() || null
  );
}

export default function ServiceRequestDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [req, setReq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(null);

  const replyRef = useRef(null);
  const noteRef = useRef(null);

  const load = async (opts = { silent: false }) => {
    if (!opts.silent) {
      setLoading(true);
      setError(null);
    }
    try {
      if (!id) {
        setError("No request id provided");
        setReq(null);
        return;
      }
      const res = await api.get(`/api/requests/${id}`);
      const doc = res?.data ?? null;
      setReq(doc);
    } catch (err) {
      console.error("Failed to load request:", err);
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Failed to fetch request details"
      );
      setReq(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    try {
      ensureConnected();
    } catch (e) {}

    const onUpdate = (payload) => {
      try {
        if (!payload) return;
        const matchId = payload._id || payload.id || payload.requestId;
        if (String(matchId) === String(id)) setReq(payload);
      } catch (e) {
        console.warn("request:update handler error", e);
      }
    };

    const onNew = (payload) => {
      try {
        if (!payload) return;
        const matchId = payload._id || payload.id;
        if (String(matchId) === String(id)) load({ silent: true });
      } catch (e) {}
    };

    try {
      if (socket && socket.on) {
        socket.on("request:update", onUpdate);
        socket.on("request:new", onNew);
      }
    } catch (e) {
      console.warn("Failed to attach socket listeners", e);
    }

    return () => {
      try {
        if (socket && socket.off) {
          socket.off("request:update", onUpdate);
          socket.off("request:new", onNew);
        }
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const sendReply = async () => {
    if (!reply.trim()) return;
    const message = reply.trim();
    if (!req) return;
    const optimistic = {
      ...req,
      replies: [...(req.replies || []), { message, createdAt: new Date() }],
    };
    setReq(optimistic);
    setReply("");
    try {
      await api.post(`/api/requests/${id}/reply`, { message });
      setTimeout(() => load({ silent: true }), 600);
      try {
        if (socket && socket.connected)
          socket.emit("request:reply", { id, message });
      } catch (e) {}
    } catch (err) {
      console.error("sendReply failed", err);
      setError("Failed to send reply");
      await load({ silent: true });
    }
  };

  const addNote = async () => {
    if (!note.trim()) return;
    const n = note.trim();
    if (!req) return;
    const optimistic = {
      ...req,
      notes: [...(req.notes || []), { note: n, createdAt: new Date() }],
    };
    setReq(optimistic);
    setNote("");
    try {
      await api.post(`/api/requests/${id}/notes`, { note: n });
      setTimeout(() => load({ silent: true }), 600);
    } catch (err) {
      console.error("addNote failed", err);
      setError("Failed to add note");
      await load({ silent: true });
    }
  };

  const copyToClipboard = async (val) => {
    try {
      await navigator.clipboard.writeText(val);
      alert("Phone copied to clipboard");
    } catch (e) {
      console.warn("copy failed", e);
    }
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="container py-5 text-center">
        <h4 className="text-danger">Error</h4>
        <p className="text-muted">{String(error)}</p>
        <div className="mt-3">
          <button
            className="btn btn-outline-primary me-2"
            onClick={() => load()}
          >
            Retry
          </button>
          <button
            className="btn btn-outline-secondary"
            onClick={() => navigate(-1)}
          >
            <FaArrowLeft /> Back
          </button>
        </div>
      </div>
    );
  }

  if (!req) {
    return (
      <div className="container py-5 text-center">
        <h4>Not found</h4>
        <p className="text-muted">Request not found.</p>
      </div>
    );
  }

  const phone = tryPhone(req);

  return (
    <div className="container py-4">
      <div className="card rounded-3 shadow-sm">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-start mb-3">
            <div>
              <h4 className="fw-bold mb-1">
                {req.type || "Request"} — {req.name || "Anonymous"}
              </h4>
              <div className="small text-muted d-flex gap-3 align-items-center">
                {req.email && <span>{req.email}</span>}
                {phone && (
                  <span className="d-flex align-items-center gap-2">
                    <FaPhone />{" "}
                    <a href={`tel:${phone}`} className="text-decoration-none">
                      {phone}
                    </a>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary"
                      onClick={() => copyToClipboard(phone)}
                      title="Copy phone"
                    >
                      <FaCopy />
                    </button>
                  </span>
                )}
                <span>
                  {req.createdAt
                    ? new Date(req.createdAt).toLocaleString()
                    : ""}
                </span>
              </div>
            </div>

            <div className="text-end">
              <div className="small text-muted">Status</div>
              <div style={{ marginTop: 6 }}>
                <StatusText status={req.status} />
              </div>
              <div className="mt-3">
                <button
                  className="btn btn-outline-secondary"
                  onClick={() => navigate(-1)}
                >
                  <FaArrowLeft /> Back
                </button>
              </div>
            </div>
          </div>

          <div className="row g-3">
            <div className="col-md-8">
              <div className="card mb-3 border-0 shadow-sm">
                <div className="card-body">
                  <h6 className="mb-2">Message</h6>
                  <p className="mb-0" style={{ color: "#333" }}>
                    {req.message || "-"}
                  </p>
                </div>
              </div>

              <div className="card mb-3 border-0 shadow-sm">
                <div className="card-body">
                  <h6 className="mb-2">Replies</h6>
                  {(req.replies || []).length === 0 ? (
                    <div className="text-muted">No replies yet.</div>
                  ) : (
                    <ul className="list-group mb-2">
                      {(req.replies || [])
                        .slice()
                        .reverse()
                        .map((r, i) => (
                          <li key={i} className="list-group-item">
                            <div className="small text-muted">
                              {r.createdAt
                                ? new Date(r.createdAt).toLocaleString()
                                : ""}
                            </div>
                            <div>{r.message || r.text || "-"}</div>
                          </li>
                        ))}
                    </ul>
                  )}

                  <div className="input-group">
                    <input
                      ref={replyRef}
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      className="form-control"
                      placeholder="Write a reply to the customer"
                    />
                    <button className="btn btn-primary" onClick={sendReply}>
                      <FaPaperPlane />
                    </button>
                  </div>
                </div>
              </div>

              <div className="card border-0 shadow-sm">
                <div className="card-body">
                  <h6 className="mb-2">Internal notes</h6>
                  {(req.notes || []).length === 0 ? (
                    <div className="text-muted">No internal notes.</div>
                  ) : (
                    <ul className="list-group mb-2">
                      {(req.notes || [])
                        .slice()
                        .reverse()
                        .map((n, i) => (
                          <li key={i} className="list-group-item">
                            <div className="small text-muted">
                              {n.createdAt
                                ? new Date(n.createdAt).toLocaleString()
                                : ""}
                            </div>
                            <div>{n.note || n.text || "-"}</div>
                          </li>
                        ))}
                    </ul>
                  )}

                  <div className="input-group">
                    <input
                      ref={noteRef}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="form-control"
                      placeholder="Add an internal note"
                    />
                    <button
                      className="btn btn-outline-secondary"
                      onClick={addNote}
                    >
                      <FaStickyNote />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card border-0 shadow-sm p-3">
                <div className="small text-muted">Meta</div>
                <div className="mt-2 small">
                  <div>
                    <strong>Created</strong>
                  </div>
                  <div className="mb-2">
                    {req.createdAt
                      ? new Date(req.createdAt).toLocaleString()
                      : "-"}
                  </div>

                  <div>
                    <strong>Source</strong>
                  </div>
                  <div className="mb-2">{req.source || "web"}</div>

                  <div>
                    <strong>IP</strong>
                  </div>
                  <div>{req.ip || "-"}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

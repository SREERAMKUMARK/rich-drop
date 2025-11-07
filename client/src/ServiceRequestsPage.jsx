// client/src/ServiceRequestsPage.jsx
import { useEffect, useRef, useState } from "react";
import { FaSyncAlt } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import api from "./api";
import socket, { ensureConnected, joinUserRoom } from "./socket";

/**
 * ServiceRequestsPage
 * - Single-column layout: large centered form (removed the right column / "Your requests")
 * - Keeps submit behavior: stays on the page after submit
 * - Keeps realtime hooks for logged-in users (no visible list)
 */

function getStoredUserId() {
  try {
    const raw = localStorage.getItem("userId");
    if (raw) return raw;
  } catch (e) {}
  return null;
}

export default function ServiceRequestsPage() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    type: "general",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [loadingMine, setLoadingMine] = useState(false);
  const navigate = useNavigate();
  const userId = getStoredUserId();

  // keep stable refs for socket handlers (we don't render the list here,
  // but we keep hooks in case you want to extend later)
  const onRequestUpdateRef = useRef(null);
  const onRequestNewRef = useRef(null);

  useEffect(() => {
    ensureConnected();

    if (userId) {
      try {
        joinUserRoom(userId);
      } catch (e) {}
      // optional: if you want to fetch user's requests silently for some reason,
      // you can enable loadMyRequests() here. For now we keep it disabled since
      // the UI no longer shows the list.
      // loadMyRequests();
    }

    if (socket && socket.on) {
      onRequestUpdateRef.current = (doc) => {
        // placeholder — no visible list, but you can hook into this to show notifications
        // console.debug("request:update", doc);
      };
      onRequestNewRef.current = (doc) => {
        // placeholder
        // console.debug("request:new", doc);
      };

      socket.on("request:update", onRequestUpdateRef.current);
      socket.on("request:new", onRequestNewRef.current);
    }

    return () => {
      try {
        if (socket && socket.off) {
          if (onRequestUpdateRef.current)
            socket.off("request:update", onRequestUpdateRef.current);
          else socket.off("request:update");
          if (onRequestNewRef.current)
            socket.off("request:new", onRequestNewRef.current);
          else socket.off("request:new");
        }
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.message || !form.message.trim())
      return alert("Please provide a message");
    setSubmitting(true);
    try {
      const res = await api.post("/api/requests", form);
      const doc = (res?.data && (res.data.request || res.data)) || null;

      // lightweight success notification (keeps user on page)
      alert("Request submitted. We will contact you soon.");

      // clear form but preserve name/email/phone for convenience
      setForm({ ...form, message: "" });

      // If logged-in user, you might want to do optimistic UI elsewhere.
      // We intentionally do NOT navigate anywhere.
    } catch (err) {
      console.error("submit request error", err);
      alert("Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container py-5">
      <div className="d-flex justify-content-between align-items-center mb-4">
        <div>
          <h3 className="mb-0">Contact / Service Request</h3>
          <div className="small text-muted">
            Submit your query and our team will contact you.
          </div>
        </div>

        <div>
          <button
            className="btn btn-outline-primary"
            onClick={() => {
              if (!userId) {
                alert("Log in to enable syncing / realtime features.");
                return;
              }
              // placeholder refresh handler — nothing visible to refresh here
              setLoadingMine(true);
              setTimeout(() => setLoadingMine(false), 600);
            }}
          >
            <FaSyncAlt /> Refresh
          </button>
        </div>
      </div>

      <div className="row justify-content-center">
        <div className="col-lg-6">
          <div className="card shadow-sm rounded-3 p-4">
            <h5 className="mb-3">New request</h5>
            <form onSubmit={submit}>
              <div className="mb-2">
                <label className="form-label small">Name</label>
                <input
                  className="form-control"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="mb-2 d-flex gap-2">
                <div style={{ flex: 1 }}>
                  <label className="form-label small">Email</label>
                  <input
                    className="form-control"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                  />
                </div>
                <div style={{ width: 180 }}>
                  <label className="form-label small">Phone</label>
                  <input
                    className="form-control"
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="mb-2">
                <label className="form-label small">Type</label>
                <select
                  className="form-select"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                >
                  <option value="general">General</option>
                  <option value="service">Service</option>
                  <option value="sales">Sales</option>
                  <option value="complaint">Complaint</option>
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small">Message</label>
                <textarea
                  className="form-control"
                  rows={6}
                  value={form.message}
                  onChange={(e) =>
                    setForm({ ...form, message: e.target.value })
                  }
                />
              </div>

              <div className="d-flex justify-content-between align-items-center">
                <div className="text-muted small">
                  You can submit multiple requests — we will notify you.
                </div>
                <button className="btn btn-primary" disabled={submitting}>
                  {submitting ? "Submitting…" : "Submit request"}
                </button>
              </div>
            </form>
          </div>

          {/* optional small hint area below the form */}
          <div className="text-center mt-3 text-muted small">
            {userId
              ? "You're logged in — requests will be associated with your account."
              : "Not logged in — provide an email/phone so we can contact you."}
          </div>
        </div>
      </div>
    </div>
  );
}

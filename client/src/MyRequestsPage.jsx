// client/src/MyRequestsPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaCheckCircle, FaClock, FaSyncAlt } from "react-icons/fa";
import socket, { ensureConnected } from "./socket";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

export default function MyRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Fetch user requests
  const loadRequests = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get(`${API_BASE}/api/requests/mine`, {
        withCredentials: true,
      });
      setRequests(Array.isArray(res.data) ? res.data : res.data?.items || []);
    } catch (err) {
      console.error("Failed to load requests:", err);
      setError(
        err.response?.data?.error || err.message || "Failed to load requests"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();

    // ensure socket connection
    ensureConnected();

    // realtime request updates
    socket.on("request:updated", (updated) => {
      setRequests((prev) =>
        prev.map((r) => (r._id === updated._id ? updated : r))
      );
    });

    return () => {
      socket.off("request:updated");
    };
  }, []);

  const renderStatusBadge = (status) => {
    switch ((status || "").toLowerCase()) {
      case "resolved":
      case "closed":
        return (
          <span className="badge bg-success d-flex align-items-center gap-1">
            <FaCheckCircle /> Resolved
          </span>
        );
      case "in-progress":
        return (
          <span className="badge bg-warning text-dark d-flex align-items-center gap-1">
            <FaSyncAlt className="spin" /> In Progress
          </span>
        );
      case "pending":
      default:
        return (
          <span className="badge bg-secondary d-flex align-items-center gap-1">
            <FaClock /> Pending
          </span>
        );
    }
  };

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      {/* Header */}
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">📋 My Requests</h2>
          <a href="/" className="btn btn-outline-primary rounded-pill">
            Back to Home
          </a>
        </div>
      </div>

      {/* Banner */}
      <div
        className="text-white text-center d-flex align-items-center justify-content-center"
        style={{
          height: "220px",
          background:
            "linear-gradient(rgba(0,0,70,0.6), rgba(0,0,70,0.6)), url('https://images.unsplash.com/photo-1605902711622-cfb43c4437b9') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">Your Support Requests</h1>
          <p className="lead">Track status and updates in real time</p>
        </div>
      </div>

      {/* Content */}
      <div className="container py-5">
        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" />
          </div>
        ) : error ? (
          <div className="alert alert-danger text-center">
            {error}
            <button
              className="btn btn-sm btn-link ms-2"
              onClick={() => loadRequests()}
            >
              Retry
            </button>
          </div>
        ) : requests.length === 0 ? (
          <div className="text-center text-muted py-5">
            You haven’t made any requests yet.
            <a href="/request" className="btn btn-primary btn-sm ms-2">
              Submit a Request
            </a>
          </div>
        ) : (
          <div className="row g-4">
            {requests.map((req) => (
              <motion.div
                key={req._id}
                className="col-md-6 col-lg-4"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
              >
                <div className="card shadow-sm border-0 rounded-4 h-100">
                  <div className="card-body d-flex flex-column">
                    <h6 className="fw-bold mb-1">
                      {req.subject || "Customer Request"}
                    </h6>
                    <div className="text-muted small mb-2">
                      {new Date(req.createdAt).toLocaleString()}
                    </div>
                    <p className="flex-grow-1 text-muted small mb-2">
                      {req.message || "(no message)"}
                    </p>

                    <div className="d-flex justify-content-between align-items-center mt-auto">
                      {renderStatusBadge(req.status)}
                      <span className="text-muted small">
                        #{req._id.slice(-6)}
                      </span>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <div className="text-center text-muted small py-4">
        Realtime updates powered by Socket.IO ⚡
      </div>
    </div>
  );
}

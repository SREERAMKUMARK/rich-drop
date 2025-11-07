// client/src/CustomerRequestPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  FaCommentDots,
  FaEnvelope,
  FaPaperPlane,
  FaUser,
} from "react-icons/fa";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

export default function CustomerRequestPage() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    message: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setSubmitting(true);

    try {
      const res = await axios.post(`${API_BASE}/api/requests`, form, {
        withCredentials: true,
      });
      if (res.data && res.data.ok) {
        setSuccessMsg("Your request has been sent successfully! 🎉");
        setForm({ name: "", email: "", phone: "", message: "" });
      } else {
        throw new Error(res.data?.error || "Unexpected response");
      }
    } catch (err) {
      console.error("Request submission failed:", err);
      setErrorMsg(
        err.response?.data?.error ||
          err.message ||
          "Failed to submit your request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      {/* Header */}
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">📨 Contact Support</h2>
          <a href="/" className="btn btn-outline-primary rounded-pill">
            Back to Home
          </a>
        </div>
      </div>

      {/* Banner */}
      <div
        className="text-white text-center d-flex align-items-center justify-content-center"
        style={{
          height: "250px",
          background:
            "linear-gradient(rgba(0,0,50,0.6), rgba(0,0,70,0.6)), url('https://images.unsplash.com/photo-1600585154340-be6161a56a0c') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">We’re Here to Help</h1>
          <p className="lead">Send your query, feedback, or service request.</p>
        </div>
      </div>

      {/* Contact Form */}
      <div className="container py-5" style={{ maxWidth: 720 }}>
        <motion.form
          className="card shadow-sm border-0 p-4 rounded-4"
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h4 className="fw-bold text-primary mb-3">
            <FaPaperPlane className="me-2" />
            Submit Your Request
          </h4>

          <div className="mb-3">
            <label className="form-label">
              <FaUser className="me-2 text-muted" />
              Name
            </label>
            <input
              type="text"
              className="form-control"
              name="name"
              value={form.name}
              onChange={handleChange}
              required
              placeholder="Your full name"
            />
          </div>

          <div className="mb-3">
            <label className="form-label">
              <FaEnvelope className="me-2 text-muted" />
              Email
            </label>
            <input
              type="email"
              className="form-control"
              name="email"
              value={form.email}
              onChange={handleChange}
              required
              placeholder="you@example.com"
            />
          </div>

          <div className="mb-3">
            <label className="form-label">Phone</label>
            <input
              type="text"
              className="form-control"
              name="phone"
              value={form.phone}
              onChange={handleChange}
              placeholder="Optional"
            />
          </div>

          <div className="mb-3">
            <label className="form-label">
              <FaCommentDots className="me-2 text-muted" />
              Message / Request Details
            </label>
            <textarea
              className="form-control"
              rows="4"
              name="message"
              value={form.message}
              onChange={handleChange}
              required
              placeholder="Describe your issue or request..."
            />
          </div>

          {successMsg && (
            <div className="alert alert-success">{successMsg}</div>
          )}
          {errorMsg && <div className="alert alert-danger">{errorMsg}</div>}

          <button
            type="submit"
            className="btn btn-primary w-100 fw-bold py-2 mt-2"
            disabled={submitting}
          >
            {submitting ? "Sending..." : "Send Request"}
          </button>
        </motion.form>
      </div>

      {/* Footer */}
      <div className="text-center text-muted py-4 small">
        © {new Date().getFullYear()} AquaPure Systems — Customer Care
      </div>
    </div>
  );
}

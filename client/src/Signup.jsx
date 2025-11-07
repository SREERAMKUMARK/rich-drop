// client/src/Signup.jsx
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "./api"; // ensure client/src/api.js exists

export default function Signup() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) =>
    setFormData((s) => ({ ...s, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Basic client-side validations
    if (formData.password !== formData.confirmPassword) {
      alert("Passwords do not match!");
      return;
    }

    if (!/^[0-9]{10}$/.test(formData.phone)) {
      alert("Please enter a valid 10-digit phone number!");
      return;
    }

    setLoading(true);
    try {
      const res = await api.post("/api/auth/register", {
        name: formData.name,
        email: formData.email,
        phone: formData.phone,
        password: formData.password,
        confirmPassword: formData.confirmPassword,
      });

      console.log("Register response:", res.data);
      if (res?.data?.email || res?.data?.ok) {
        alert("Registration successful — please login");
        navigate("/login");
      } else {
        alert("Registration failed. See console for details.");
      }
    } catch (err) {
      console.error("Registration error:", err);
      const msg =
        err?.response?.data?.error ||
        (err?.response?.data && JSON.stringify(err.response.data)) ||
        err.message;
      alert("Registration failed: " + msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="d-flex justify-content-center align-items-center vh-100 position-relative"
      style={{
        // 🔹 Use same background as Login page
        backgroundImage: `url('WhatsApp Image 2025-10-26 at 18.39.12_15b6ba75.jpg')`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
        overflow: "hidden",
      }}
    >
      {/* 🔹 Dark overlay for contrast */}
      <div
        className="position-absolute top-0 start-0 w-100 h-100"
        style={{
          backgroundColor: "rgba(0,0,0,0.45)",
          zIndex: 0,
        }}
      ></div>

      {/* 🔹 Glassmorphism signup card */}
      <div
        className="card shadow-lg p-4 position-relative"
        style={{
          width: 400,
          borderRadius: 18,
          zIndex: 1,
          background: "rgba(255,255,255,0.16)",
          border: "1px solid rgba(255,255,255,0.18)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
        }}
      >
        <h1
          className="text-center mb-3 fw-bold"
          style={{ color: "#e7f6ff", textShadow: "0 2px 6px rgba(0,0,0,0.45)" }}
        >
          Welcome to Rich Drop
        </h1>
        <h4
          className="text-center mb-4"
          style={{ color: "rgba(255,255,255,0.85)", fontWeight: 500 }}
        >
          Create your account
        </h4>

        <form onSubmit={handleSubmit}>
          {/* Full Name */}
          <div className="mb-3">
            <label
              htmlFor="name"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Full Name
            </label>
            <input
              id="name"
              name="name"
              value={formData.name}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your name"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          {/* Email */}
          <div className="mb-3">
            <label
              htmlFor="email"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your email"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          {/* Phone */}
          <div className="mb-3">
            <label
              htmlFor="phone"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Phone Number
            </label>
            <input
              id="phone"
              name="phone"
              type="tel"
              value={formData.phone}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your 10-digit phone number"
              pattern="[0-9]{10}"
              maxLength={10}
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          {/* Password */}
          <div className="mb-3">
            <label
              htmlFor="password"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              value={formData.password}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Enter your password"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          {/* Confirm Password */}
          <div className="mb-4">
            <label
              htmlFor="confirmPassword"
              className="form-label fw-semibold"
              style={{ color: "rgba(255,255,255,0.9)" }}
            >
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              value={formData.confirmPassword}
              onChange={handleChange}
              className="form-control form-control-lg"
              placeholder="Re-enter your password"
              required
              style={{
                backgroundColor: "rgba(255,255,255,0.12)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "#fff",
                borderRadius: 10,
                height: 50,
                paddingLeft: 14,
                paddingRight: 14,
              }}
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className="btn w-100 btn-lg rounded-pill"
            disabled={loading}
            style={{
              background:
                "linear-gradient(90deg, rgba(41,112,255,0.95), rgba(0,168,255,0.9))",
              color: "#fff",
              border: "none",
              height: 50,
              fontWeight: 600,
              boxShadow: "0 6px 18px rgba(20,120,255,0.28)",
            }}
          >
            {loading ? "Registering..." : "Register"}
          </button>
        </form>

        <p
          className="text-center mt-3 mb-0"
          style={{ color: "rgba(255,255,255,0.85)" }}
        >
          Already have an account?{" "}
          <Link
            to="/login"
            className="text-decoration-none fw-semibold"
            style={{ color: "#cbe8ff" }}
          >
            Login
          </Link>
        </p>
      </div>
    </div>
  );
}

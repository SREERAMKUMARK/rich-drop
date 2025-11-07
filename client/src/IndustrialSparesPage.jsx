// client/src/IndustrialSparesPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${u}`;
  return `${API_BASE.replace(/\/$/, "")}/${u.replace(/^\/+/, "")}`;
}

export default function IndustrialSparesPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState(null);

  const load = async () => {
    setLoading(true);
    setServerError(null);
    try {
      // Use the slug route (keeps parity with other category pages)
      const res = await axios.get(`${API_BASE}/api/products/industrial-spares`);
      const data = res.data;
      const list = Array.isArray(data) ? data : data?.items || [];
      // Normalize images into absolute urls
      const normalized = list.map((p) => {
        const cp = { ...p };
        if (Array.isArray(cp.images)) cp.images = cp.images.map(getImageUrl);
        if (cp.image) cp.image = getImageUrl(cp.image);
        return cp;
      });
      setProducts(normalized);
    } catch (err) {
      console.error("Failed to load industrial spares:", err);
      setServerError("Failed to load products");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">⚙️ Industrial RO Spares</h2>
          <Link
            to="/dashboard"
            className="btn btn-outline-primary rounded-pill"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>

      <div
        className="text-white text-center d-flex align-items-center justify-content-center"
        style={{
          height: "250px",
          background:
            "linear-gradient(rgba(0,0,70,0.5), rgba(0,0,70,0.5)), url('https://images.unsplash.com/photo-1581091012184-5c1a6d71c3f6') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">Industrial RO Spare Parts</h1>
          <p className="lead">Durable • Reliable • High-Performance</p>
        </div>
      </div>

      <div className="container my-5">
        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status" />
          </div>
        ) : serverError ? (
          <div className="alert alert-danger text-center">{serverError}</div>
        ) : products.length === 0 ? (
          <div className="text-center text-muted py-5">No products</div>
        ) : (
          <div className="row g-4">
            {products.map((product) => (
              <motion.div
                key={product._id || product.id}
                className="col-md-6 col-lg-3"
                whileHover={{ scale: 1.03, y: -5 }}
              >
                <div
                  className="card border-0 shadow-sm rounded-4 h-100 position-relative"
                  style={{ cursor: "pointer" }}
                >
                  <img
                    src={
                      product.image ||
                      (product.images && product.images[0]) ||
                      `https://source.unsplash.com/400x400/?industrial,part&sig=${
                        product._id || product.id
                      }`
                    }
                    className="card-img-top rounded-top-4"
                    alt={product.name}
                    style={{ height: 160, objectFit: "cover" }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = "/placeholder.png";
                    }}
                    onClick={() =>
                      navigate(`/indrospare/${product._id || product.id}`)
                    }
                  />
                  <div
                    className="card-body d-flex flex-column"
                    onClick={() =>
                      navigate(`/indrospare/${product._id || product.id}`)
                    }
                  >
                    <h6 className="fw-bold">{product.name}</h6>

                    <div className="d-flex align-items-center mb-2">
                      {Array.from({ length: 5 }, (_, i) => (
                        <FaStar
                          key={i}
                          className={`me-1 ${
                            i < Math.floor(product.rating || 4)
                              ? "text-warning"
                              : "text-secondary"
                          }`}
                        />
                      ))}
                      <small className="text-muted ms-1">
                        {(product.rating || 4).toFixed(1)}
                      </small>
                    </div>

                    <p className="fw-bold fs-5 text-primary">
                      ₹ {product.price || product.mrp || 0}
                    </p>

                    <Link
                      to={`/indrospare/${product._id || product.id}`}
                      className="stretched-link"
                    />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// client/src/DomesticSparesPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/**
 * getImageUrl - convert server-provided path ("/uploads/..." or filename)
 * into an absolute URL pointing at API_BASE. If URL already absolute it is returned.
 */
function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  // if starts with slash use API_BASE + u
  if (u.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${u}`;
  // otherwise prefix with API_BASE and a slash
  return `${API_BASE.replace(/\/$/, "")}/${u.replace(/^\/+/, "")}`;
}

export default function DomesticSparesPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState(null);

  const load = async () => {
    setLoading(true);
    setServerError(null);
    try {
      // keep parity with other pages - use slug route on server
      const res = await axios.get(`${API_BASE}/api/products/domestic-spares`);
      const data = res.data;
      const list = Array.isArray(data) ? data : data?.items || [];

      // Normalize image fields into absolute URLs to avoid flicker / 404s
      const normalized = list.map((p) => {
        const cp = { ...p };
        if (Array.isArray(cp.images)) {
          cp.images = cp.images.map((u) => getImageUrl(u));
        }
        if (cp.image) cp.image = getImageUrl(cp.image);
        return cp;
      });

      setProducts(normalized);
    } catch (err) {
      console.error("Failed to load domestic spares:", err);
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
          <h2 className="fw-bold text-primary m-0">🔧 Domestic RO Spares</h2>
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
            "linear-gradient(rgba(0,0,50,0.6), rgba(0,0,50,0.6)), url('https://images.unsplash.com/photo-1581091012184-5c1a6d71c3f6') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">Domestic RO Spare Parts</h1>
          <p className="lead">Reliable • Durable • Affordable</p>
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
                      `https://source.unsplash.com/400x400/?filter,water&sig=${
                        product._id || product.id
                      }`
                    }
                    className="card-img-top rounded-top-4"
                    alt={product.name || product.title || "Product"}
                    style={{ height: 160, objectFit: "cover" }}
                    // single-run error handler to avoid flicker loops
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = "/placeholder.png";
                    }}
                    onClick={() =>
                      navigate(`/domrospare/${product._id || product.id}`)
                    }
                  />
                  <div
                    className="card-body d-flex flex-column"
                    onClick={() =>
                      navigate(`/domrospare/${product._id || product.id}`)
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
                      to={`/domrospare/${product._id || product.id}`}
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

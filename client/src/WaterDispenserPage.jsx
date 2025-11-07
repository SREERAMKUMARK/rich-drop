// client/src/WaterDispenserPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/**
 * getImageUrl - normalize a stored path ("/uploads/...", "uploads/...", "http://...", "data:...")
 * into an absolute URL the browser can request. Returns "/placeholder.png" when no usable value.
 */
function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^data:/i.test(u)) return u; // allow data URLs
  if (/^https?:\/\//i.test(u)) return u;
  // ensure leading slash and prefix API_BASE
  const cleaned = u.startsWith("/") ? u : `/${u}`;
  return `${API_BASE.replace(/\/$/, "")}${cleaned}`;
}

export default function WaterDispenserPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      // The publicProducts route returns { items, meta } or an array.
      const res = await axios.get(`${API_BASE}/api/products/water-dispenser`);
      const data = res.data;
      const list = Array.isArray(data) ? data : data?.items || [];

      // Normalize image fields for each product so UI gets absolute urls
      const normalized = list.map((p) => {
        const copy = { ...p };
        // unify images array
        if (!Array.isArray(copy.images) && copy.image) {
          copy.images = [copy.image];
        }
        if (!Array.isArray(copy.images)) copy.images = [];

        // make absolute urls
        copy.images = copy.images
          .map((u) => (u ? getImageUrl(u) : "/placeholder.png"))
          .filter(Boolean);
        copy.image = copy.image
          ? getImageUrl(copy.image)
          : copy.images[0] || "/placeholder.png";

        // defensive fallbacks
        copy.price =
          typeof copy.price !== "undefined" ? copy.price : copy.mrp ?? 0;
        copy.stock = typeof copy.stock !== "undefined" ? copy.stock : 0;

        return copy;
      });

      setProducts(normalized);
    } catch (err) {
      console.error("Failed to load water dispenser products:", err);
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
          <h2 className="fw-bold text-primary m-0">🚰 Water Dispensers</h2>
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
            "linear-gradient(rgba(0,0,70,0.5), rgba(0,0,70,0.5)), url('https://images.unsplash.com/photo-1607703703671-04878ccdbdcf') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">Premium Water Dispensers</h1>
          <p className="lead">Convenience • Style • Reliable Performance</p>
        </div>
      </div>

      <div className="container my-5">
        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status" />
          </div>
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
                  className="card border-0 shadow-sm rounded-4 h-100"
                  onClick={() =>
                    navigate(`/disproduct/${product._id || product.id}`)
                  }
                  style={{ cursor: "pointer" }}
                >
                  {/* Robust img src: product.image should already be normalized by load() */}
                  <img
                    src={
                      product.image ||
                      (product.images && product.images[0]) ||
                      "/placeholder.png"
                    }
                    className="card-img-top rounded-top-4"
                    alt={product.name || "Product"}
                    style={{
                      width: "100%",
                      height: 160,
                      display: "block",
                      objectFit: "cover",
                      background: "#f6f8fb",
                    }}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = "/placeholder.png";
                    }}
                  />
                  <div className="card-body d-flex flex-column">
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

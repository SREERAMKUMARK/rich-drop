// client/src/DomesticROPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/**
 * getImageUrl - normalize image paths from server
 * (handles "/uploads/..", "uploads/..", "http://..", or data URLs)
 */
function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^data:/i.test(u)) return u; // support base64 inline images
  if (/^https?:\/\//i.test(u)) return u;
  const cleaned = u.startsWith("/") ? u : `/${u}`;
  return `${API_BASE.replace(/\/$/, "")}${cleaned}`;
}

export default function DomesticROPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Load Domestic RO systems from API
  const loadProducts = async () => {
    setLoading(true);
    try {
      // endpoint for domestic RO category (adjust if needed)
      const res = await axios.get(`${API_BASE}/api/products/domestic-ro`);
      const data = res.data;
      const list = Array.isArray(data) ? data : data?.items || [];

      // normalize all product images & fields
      const normalized = list.map((p) => {
        const product = { ...p };

        // unify image array
        if (!Array.isArray(product.images) && product.image) {
          product.images = [product.image];
        }
        if (!Array.isArray(product.images)) product.images = [];

        // convert image paths to full URLs
        product.images = product.images.map(getImageUrl);
        product.image = product.image
          ? getImageUrl(product.image)
          : product.images[0] || "/placeholder.png";

        product.price =
          typeof product.price !== "undefined"
            ? product.price
            : product.mrp ?? 0;
        product.stock =
          typeof product.stock !== "undefined" ? product.stock : 0;

        return product;
      });

      setProducts(normalized);
    } catch (err) {
      console.error("Failed to load Domestic RO products:", err);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      {/* Header */}
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">💧 Domestic RO Systems</h2>
          <Link
            to="/dashboard"
            className="btn btn-outline-primary rounded-pill"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>

      {/* Banner */}
      <div
        className="text-white text-center d-flex align-items-center justify-content-center"
        style={{
          height: "250px",
          background:
            "linear-gradient(rgba(0,0,70,0.5), rgba(0,0,70,0.5)), url('https://images.unsplash.com/photo-1526401485004-2fda9f4f74f1') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">Premium Domestic RO Systems</h1>
          <p className="lead">Pure Water • Better Health • Trusted Quality</p>
        </div>
      </div>

      {/* Products Section */}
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
                    navigate(`/product/${product._id || product.id}`)
                  }
                  style={{ cursor: "pointer" }}
                >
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

                    {/* Rating */}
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

                    {/* Price */}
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

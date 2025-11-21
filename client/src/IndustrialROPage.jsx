// client/src/IndustrialROPage.jsx
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import api from "./api"; // use central axios instance (same as other pages)
import makeUrl from "./utils/makeUrl"; // robust URL builder (handles Cloudinary, /uploads, bare names)

export default function IndustrialROPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState(null);

  const load = async () => {
    setLoading(true);
    setServerError(null);
    try {
      // Use category endpoint like other pages
      const res = await api.get("/api/products/industrial-ro");
      const data = res.data;
      const list = Array.isArray(data) ? data : data?.items || [];

      // Normalize images once (prevents repeated src changes)
      const normalized = list.map((p) => {
        const cp = { ...p };

        // ensure images array exists and unify single image into images[]
        if (!Array.isArray(cp.images) && cp.image) {
          cp.images = [cp.image];
        }
        if (!Array.isArray(cp.images)) cp.images = [];

        // convert to absolute urls using makeUrl (handles Cloudinary, absolute, data:, /uploads, bare names)
        cp.images = cp.images.map((u) => (u ? makeUrl(u) : "/placeholder.png")).filter(Boolean);

        cp.image = cp.image ? makeUrl(cp.image) : cp.images[0] || "/placeholder.png";

        // defensive fallbacks
        cp.price = typeof cp.price !== "undefined" ? cp.price : cp.mrp ?? 0;
        cp.stock = typeof cp.stock !== "undefined" ? cp.stock : 0;

        return cp;
      });

      setProducts(normalized);
    } catch (err) {
      console.error("Failed to load industrial RO products:", err);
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
      {/* Header */}
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">🏭 Industrial RO Systems</h2>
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
            "linear-gradient(rgba(0,0,50,0.6), rgba(0,0,50,0.6)), url('https://images.unsplash.com/photo-1581090700227-4c4f50a04f09') center/cover no-repeat",
        }}
      >
        <div>
          <h1 className="fw-bold">High-Capacity Industrial RO Systems</h1>
          <p className="lead">
            Reliable • Efficient • Large-Scale Purification
          </p>
        </div>
      </div>

      {/* Products Grid */}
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
            {products.map((product) => {
              const imgSrc =
                product.image ||
                (Array.isArray(product.images) && product.images[0]) ||
                `https://source.unsplash.com/400x400/?industrial,water&sig=${
                  product._id || product.id
                }`;

              return (
                <motion.div
                  key={product._id || product.id}
                  className="col-md-6 col-lg-3"
                  whileHover={{ scale: 1.03, y: -5 }}
                >
                  <div
                    className="card border-0 shadow-sm rounded-4 h-100"
                    style={{ cursor: "pointer" }}
                    onClick={() =>
                      navigate(`/disproduct/${product._id || product.id}`)
                    }
                  >
                    <img
                      src={imgSrc}
                      className="card-img-top rounded-top-4"
                      alt={product.name}
                      style={{ height: 180, objectFit: "cover" }}
                      onError={(e) => {
                        // one-time fallback to prevent flicker / repeated retries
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

                      {/* accessible fallback link */}
                      <Link
                        to={`/disproduct/${product._id || product.id}`}
                        className="stretched-link"
                      />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// client/src/IndustrialSparesPage.jsx
import axios from "axios";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import makeUrl from "./utils/makeUrl"; // use shared util for robust URL building

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";
const CATEGORY_SLUG = "industrial-spares";

/* slugify helper */
function slugify(txt = "") {
  return String(txt || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/* tolerant category matcher: checks category string, categorySlug, tags, name/description fallback */
function matchesCategory(product, slug = CATEGORY_SLUG) {
  if (!product) return false;
  const s = slugify(slug);

  // check common fields
  const cat = product.category || product.categorySlug || product.category_name || "";
  if (typeof cat === "string" && cat.length) {
    if (slugify(cat) === s) return true;
    const lower = cat.toLowerCase();
    // loose match: contains industrial and spares/parts
    if (lower.includes("industrial") && (lower.includes("spare") || lower.includes("part") || lower.includes("spares"))) return true;
  }

  // tags
  if (Array.isArray(product.tags) && product.tags.some((t) => slugify(t) === s)) return true;

  // fallback: check name/description for hints
  const name = (product.name || "").toLowerCase();
  const desc = (product.description || "").toLowerCase();
  if ((name.includes("industrial") && (name.includes("spare") || name.includes("part") || name.includes("spares"))) ||
      (desc.includes("industrial") && (desc.includes("spare") || desc.includes("part") || desc.includes("spares")))) {
    return true;
  }

  return false;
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
      // 1) try the category slug endpoint first (fast when server supports it)
      const res = await axios.get(`${API_BASE}/api/products/${CATEGORY_SLUG}`);
      const data = res.data;
      let list = Array.isArray(data) ? data : data?.items || [];

      // 2) fallback: if the endpoint returned empty, fetch all and filter client-side
      if (!list || list.length === 0) {
        try {
          const allRes = await axios.get(`${API_BASE}/api/products`);
          const all = Array.isArray(allRes.data) ? allRes.data : allRes.data?.items || [];
          list = all.filter((p) => matchesCategory(p, CATEGORY_SLUG));
        } catch (err) {
          // ignore — we'll handle below
          list = [];
        }
      }

      // Normalize image fields into absolute URLs using makeUrl
      const normalized = (list || []).map((p) => {
        const cp = { ...p };
        if (Array.isArray(cp.images)) cp.images = cp.images.map((u) => (u ? makeUrl(u) : "/placeholder.png"));
        if (cp.image) cp.image = makeUrl(cp.image);
        // defensive fields
        cp.price = typeof cp.price !== "undefined" ? cp.price : cp.mrp ?? 0;
        cp.stock = typeof cp.stock !== "undefined" ? cp.stock : 0;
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

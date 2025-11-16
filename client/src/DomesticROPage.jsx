// client/src/DomesticROPage.jsx
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { FaStar } from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import api from "./api"; // central axios instance (must exist at client/src/api.js)

/**
 * Domestic RO page
 *
 * - Uses the shared `api` instance so deployed builds use the correct VITE_API_URL.
 * - Tries server endpoint /api/products/domestic-ro first.
 * - If that returns empty, fetches /api/products and filters client-side by slug/label.
 */

/* target slug for this category */
const CATEGORY_SLUG = "domestic-ro";

/* helper: make absolute image URL from server-stored path */
function makeImageUrl(u) {
  if (!u) return "/placeholder.png";

  // already data or absolute URL
  if (/^data:/i.test(u) || /^https?:\/\//i.test(u)) return u;

  // strip leading slashes
  const cleaned = u.replace(/^\/+/, "");

  // if it already starts with "uploads/", assume server uploads base
  // api.defaults.baseURL is used for other endpoints — for images we build absolute using api.defaults.baseURL if present
  const base = (api && api.defaults && api.defaults.baseURL) ? api.defaults.baseURL.replace(/\/$/, "") : "";

  if (cleaned.startsWith("uploads/")) {
    // if VITE_UPLOADS_BASE set in environment and client/api uses it, fine — else prefix base + /uploads
    if (process.env.VITE_UPLOADS_BASE) {
      return `${process.env.VITE_UPLOADS_BASE.replace(/\/$/, "")}/${cleaned.replace(/^uploads\//, "")}`;
    }
    return `${base}/${cleaned}`;
  }

  // generic relative path -> prefix base
  if (base) return `${base}/${cleaned}`;
  return `/${cleaned}`;
}

/* helper slugify a text so we can compare labels -> slugs */
function slugify(txt = "") {
  return String(txt || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/* tolerant category match: handles slug (domestic-ro) and label ("Domestic RO System") */
function matchesDomesticCategory(product) {
  if (!product) return false;

  // category may be stored in `category` (string), or product may have tags, etc.
  const cat = product.category || product.categorySlug || "";
  if (typeof cat === "string" && cat.length) {
    if (slugify(cat) === CATEGORY_SLUG) return true;
    // also accept if label contains domestic AND ro (loose check)
    const lower = (cat || "").toLowerCase();
    if (lower.includes("domestic") && lower.includes("ro")) return true;
  }

  // also check product.category could be an object, or product.tags
  if (product.tags && Array.isArray(product.tags)) {
    if (product.tags.some((t) => slugify(t) === CATEGORY_SLUG)) return true;
  }

  // fallback: check name/description for hint (defensive)
  const name = (product.name || "").toLowerCase();
  const desc = (product.description || "").toLowerCase();
  if ((name.includes("domestic") && name.includes("ro")) || (desc.includes("domestic") && desc.includes("ro"))) {
    return true;
  }

  return false;
}

export default function DomesticROPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadProducts = async () => {
    setLoading(true);
    try {
      // 1) try backend category endpoint first (fast if backend supports it)
      let res = null;
      try {
        res = await api.get(`/api/products/${CATEGORY_SLUG}`);
      } catch (err) {
        // ignore, we'll fallback to fetching all products
        res = null;
      }

      let list = [];
      if (res && res.data) {
        // endpoint may return array or { items: [...] }
        list = Array.isArray(res.data) ? res.data : res.data.items || [];
      }

      // 2) if empty, fallback to fetching all products and filter client-side
      if (!list || list.length === 0) {
        const allRes = await api.get("/api/products");
        const all = Array.isArray(allRes.data) ? allRes.data : allRes.data?.items || [];
        list = all.filter((p) => matchesDomesticCategory(p));
      }

      // Normalize images and fields
      const normalized = (list || []).map((p) => {
        const product = { ...p };

        // image array unify
        if (!Array.isArray(product.images) && product.image) {
          product.images = [product.image];
        }
        if (!Array.isArray(product.images)) product.images = [];

        // convert to absolute URLs
        product.images = product.images.map(makeImageUrl);
        product.image = product.image ? makeImageUrl(product.image) : product.images[0] || "/placeholder.png";

        product.price = typeof product.price !== "undefined" ? product.price : product.mrp ?? 0;
        product.stock = typeof product.stock !== "undefined" ? product.stock : 0;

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
    // do not add loadProducts to deps (intentional single-load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      {/* Header */}
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <h2 className="fw-bold text-primary m-0">💧 Domestic RO Systems</h2>
          <Link to="/dashboard" className="btn btn-outline-primary rounded-pill">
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
              <motion.div key={product._id || product.id} className="col-md-6 col-lg-3" whileHover={{ scale: 1.03, y: -5 }}>
                <div
                  className="card border-0 shadow-sm rounded-4 h-100"
                  onClick={() => navigate(`/product/${product._id || product.id}`)}
                  style={{ cursor: "pointer" }}
                >
                  <img
                    src={product.image || (product.images && product.images[0]) || "/placeholder.png"}
                    className="card-img-top rounded-top-4"
                    alt={product.name || "Product"}
                    style={{ width: "100%", height: 160, display: "block", objectFit: "cover", background: "#f6f8fb" }}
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
                        <FaStar key={i} className={`me-1 ${i < Math.floor(product.rating || 4) ? "text-warning" : "text-secondary"}`} />
                      ))}
                      <small className="text-muted ms-1">{(product.rating || 4).toFixed(1)}</small>
                    </div>

                    {/* Price */}
                    <p className="fw-bold fs-5 text-primary">₹ {product.price || product.mrp || 0}</p>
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

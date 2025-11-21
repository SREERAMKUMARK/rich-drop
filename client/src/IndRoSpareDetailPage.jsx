// client/src/IndRoSpareDetailPage.jsx
import axios from "axios";
import "bootstrap/dist/css/bootstrap.min.css";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  FaCartPlus,
  FaChevronLeft,
  FaFilePdf,
  FaPhoneAlt,
  FaStar,
} from "react-icons/fa";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "./CartContext";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/**
 * makeUrl - normalize server image references into usable absolute URLs.
 * Keeps behavior identical to other detail pages: return placeholder when missing,
 * preserve absolute URLs, and prefix API_BASE for paths like "/uploads/..." or bare names.
 */
function makeUrl(u) {
  if (!u) return "/placeholder.png";
  const s = String(u).trim();
  if (/^data:/i.test(s)) return s;
  if (/^(https?:)?\/\//i.test(s)) {
    if (s.startsWith("//")) return `${window.location.protocol}${s}`;
    return s;
  }
  if (s.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${s}`;
  return `${API_BASE.replace(/\/$/, "")}/${s.replace(/^\/+/, "")}`;
}

export default function IndRoSpareDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  // safe cart context usage (not changing UI)
  let cartCtx = null;
  try {
    cartCtx = useCart();
  } catch (err) {
    console.warn("useCart not available:", err);
  }
  const addToCartFn =
    cartCtx && typeof cartCtx.addToCart === "function"
      ? cartCtx.addToCart
      : null;

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState(null);
  const [qty, setQty] = useState(1);

  // UI states for add-to-cart
  const [adding, setAdding] = useState(false);
  const [addedToast, setAddedToast] = useState(false);

  const imgRef = useRef(null);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      setLoading(true);
      setLoadingError(null);

      // 1) Try direct id route first
      try {
        const res = await axios.get(`${API_BASE}/api/products/id/${id}`);
        const p = res.data;
        if (!mounted) return;
        if (p) {
          // normalize images
          if (Array.isArray(p.images)) p.images = p.images.map((u) => makeUrl(u));
          if (p.image) p.image = makeUrl(p.image);
          // defensive fields
          p.price = typeof p.price !== "undefined" ? p.price : p.mrp ?? 0;
          p.stock = typeof p.stock !== "undefined" ? p.stock : 0;
          setProduct(p);
          setLoading(false);
          return;
        }
        // if no product returned, continue to fallback
      } catch (err) {
        // fallthrough to fallback attempt below
      }

      // 2) Fallback: fetch /api/products and try to find the product by several heuristics
      try {
        const allRes = await axios.get(`${API_BASE}/api/products`);
        const list = Array.isArray(allRes.data) ? allRes.data : allRes.data?.items || [];

        // tolerant finder: check _id, id, numeric id, or slug-like fields
        const found =
          list.find(
            (x) =>
              String(x._id) === String(id) ||
              String(x.id) === String(id) ||
              // numeric id stored as number vs string
              (typeof x.id === "number" && String(x.id) === String(id))
          ) ||
          // sometimes slug or name used in route; try matching slug-ish value
          list.find((x) => {
            const candidate = (x.slug || x.categorySlug || x.handle || "").toString().toLowerCase();
            return candidate === String(id).toLowerCase();
          }) ||
          null;

        if (!mounted) return;

        if (found) {
          const p = { ...found };
          if (Array.isArray(p.images)) p.images = p.images.map((u) => makeUrl(u));
          if (p.image) p.image = makeUrl(p.image);
          p.price = typeof p.price !== "undefined" ? p.price : p.mrp ?? 0;
          p.stock = typeof p.stock !== "undefined" ? p.stock : 0;
          setProduct(p);
          setLoading(false);
          return;
        }

        // not found
        setProduct(null);
        setLoadingError(null);
      } catch (err) {
        console.error("IndRoSpareDetail fetch fallback failed", err);
        if (!mounted) return;
        setProduct(null);
        setLoadingError("Failed to load product");
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();

    return () => {
      mounted = false;
    };
  }, [id]);

  const handleAdd = async () => {
    if (!product) return;
    if (adding) return;
    setAdding(true);

    const payload = {
      ...(product || {}),
      id: product._id || product.id,
      quantity: Number(qty) || 1,
    };

    try {
      if (addToCartFn) {
        await addToCartFn(payload);
      } else {
        // fallback to localStorage cart (safe dev fallback)
        const raw = localStorage.getItem("cart_v1");
        const existing = raw ? JSON.parse(raw) : [];
        const idx = existing.findIndex((it) => String(it.id) === String(payload.id));
        if (idx >= 0) {
          existing[idx].quantity = (Number(existing[idx].quantity) || 0) + payload.quantity;
        } else {
          existing.push(payload);
        }
        localStorage.setItem("cart_v1", JSON.stringify(existing));
        console.info("Added to localStorage fallback cart:", payload);
      }

      setAddedToast(true);
      setTimeout(() => setAddedToast(false), 1400);

      // navigate to cart after short delay so user sees toast
      setTimeout(() => navigate("/cart"), 600);
    } catch (err) {
      console.error("addToCart failed", err);
      alert("Failed to add to cart. See console for details.");
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (loadingError || !product) {
    return (
      <div className="container py-5 text-center">
        <h3>{loadingError ? "Error" : "Product not found"}</h3>
        <p className="text-muted">
          {loadingError
            ? loadingError
            : "The product you are looking for was not found."}
        </p>
        <Link to="/industrial-spares" className="btn btn-outline-primary">
          <FaChevronLeft className="me-2" /> Back to Industrial Spares
        </Link>
      </div>
    );
  }

  // prepare images and rating safely (do not change layout/design)
  const images =
    Array.isArray(product.images) && product.images.length
      ? product.images
      : product.image
      ? [product.image]
      : [];

  const rating = Number(product.rating || product.avgRating || 4);

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <div>
            <button
              className="btn btn-link text-decoration-none"
              onClick={() => navigate(-1)}
            >
              <FaChevronLeft /> Back
            </button>
          </div>
          <h5 className="m-0 fw-bold">{product.name}</h5>
          <div />
        </div>
      </div>

      <div className="container py-5">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <div className="row g-4">
            <div className="col-md-6">
              <div className="card border-0 shadow-sm rounded-4">
                <img
                  ref={imgRef}
                  src={images[0] || "/placeholder.png"}
                  className="card-img-top rounded-top-4"
                  alt={product.name}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "/placeholder.png";
                  }}
                  style={{ objectFit: "contain", maxHeight: 480 }}
                />
                <div className="card-body">
                  <p className="mb-1 text-muted">{product.short || ""}</p>
                  <div className="d-flex align-items-center">
                    {Array.from({ length: 5 }, (_, i) => (
                      <FaStar
                        key={i}
                        className={`me-1 ${
                          i < Math.floor(rating) ? "text-warning" : "text-secondary"
                        }`}
                      />
                    ))}
                    <small className="text-muted ms-2">
                      {rating.toFixed(1)}
                    </small>
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <h6 className="fw-bold">Product Description</h6>
                <p className="text-muted">{product.description}</p>

                {product.specs && (
                  <>
                    <h6 className="fw-bold">Specifications</h6>
                    <table className="table table-borderless">
                      <tbody>
                        {Object.entries(product.specs).map(([key, value]) => (
                          <tr key={key}>
                            <td
                              className="text-muted text-capitalize"
                              style={{ width: 200 }}
                            >
                              {key.replace(/_/g, " ")}
                            </td>
                            <td>{value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}

                {product.manual && (
                  <a
                    href={product.manual}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-outline-secondary me-2"
                  >
                    <FaFilePdf className="me-2" /> Download Manual
                  </a>
                )}

                <a href="tel:+919876543210" className="btn btn-outline-success">
                  <FaPhoneAlt className="me-2" /> Contact Support
                </a>
              </div>
            </div>

            <div className="col-md-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <h4 className="fw-bold">
                  ₹ {product.price || product.mrp || 0}
                </h4>
                <p className="text-muted">Inclusive of applicable taxes</p>

                <div className="d-flex align-items-center mb-3">
                  <label className="me-3">Quantity</label>
                  <input
                    type="number"
                    className="form-control w-25"
                    min={1}
                    value={qty}
                    onChange={(e) =>
                      setQty(Math.max(1, Number(e.target.value) || 1))
                    }
                  />
                </div>

                <div className="d-grid gap-2">
                  <button
                    className="btn btn-primary btn-lg rounded-pill"
                    onClick={handleAdd}
                    disabled={adding}
                  >
                    {adding ? (
                      <>
                        <span
                          className="spinner-border spinner-border-sm me-2"
                          role="status"
                          aria-hidden="true"
                        />
                        Adding…
                      </>
                    ) : (
                      <>
                        <FaCartPlus className="me-2" /> Add to Cart
                      </>
                    )}
                  </button>
                  <button
                    className="btn btn-outline-primary rounded-pill"
                    onClick={() => navigate("/industrial-spares")}
                  >
                    Continue Shopping
                  </button>
                </div>

                <div className="mt-4">
                  <h6 className="fw-bold">Delivery & Returns</h6>
                  <p className="text-muted mb-0">
                    Delivered within 5–10 business days. Bulk orders may require
                    extended lead time.
                  </p>
                </div>

                <div className="mt-4 text-muted small">
                  <p className="mb-1">SKU: {product._id || product.id}</p>
                  <p className="mb-0">
                    Category: {product.category || "Industrial Spares"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Small added toast */}
        {addedToast && (
          <div style={{ position: "fixed", right: 18, top: 90, zIndex: 1100 }}>
            <div className="badge bg-success p-3 shadow">✓ Added to cart</div>
          </div>
        )}
      </div>
    </div>
  );
}

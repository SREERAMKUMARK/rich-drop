// client/src/DomRoSpareDetailPage.jsx
import axios from "axios";
import "bootstrap/dist/css/bootstrap.min.css";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  FaCartPlus,
  FaChevronLeft,
  FaExchangeAlt,
  FaFilePdf,
  FaPhoneAlt,
  FaShieldAlt,
  FaStar,
  FaTruck,
} from "react-icons/fa";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "./CartContext";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/** makeUrl - normalize image path returned from server into full URL */
function makeUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${u}`;
  return `${API_BASE.replace(/\/$/, "")}/${u.replace(/^\/+/, "")}`;
}

export default function DomRoSpareDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const imgRef = useRef(null);
  const cartRef = useRef(null);

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  // fetch product by Mongo id or numeric id
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        // try API id route first (works for real products)
        const res = await axios.get(`${API_BASE}/api/products/id/${id}`);
        const p = res.data;
        if (!mounted) return;
        if (p) {
          // normalize images
          if (Array.isArray(p.images)) p.images = p.images.map(makeUrl);
          if (p.image) p.image = makeUrl(p.image);
          setProduct(p);
        } else {
          setProduct(null);
        }
      } catch (err) {
        // fallback: try slug-based fetch (maybe id is numeric used by demo data)
        try {
          const res2 = await axios.get(`${API_BASE}/api/products`);
          const list = Array.isArray(res2.data)
            ? res2.data
            : res2.data?.items || [];
          const found = list.find(
            (x) => String(x._id) === String(id) || String(x.id) === String(id)
          );
          if (found) {
            if (Array.isArray(found.images))
              found.images = found.images.map(makeUrl);
            if (found.image) found.image = makeUrl(found.image);
            setProduct(found);
          } else {
            setProduct(null);
          }
        } catch (e) {
          console.warn("DomRoSpareDetail fetch fallback failed", e);
          setProduct(null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => (mounted = false);
  }, [id]);

  // simple fly-to-cart visual (optional) used when adding to cart
  const flyToCart = () => {
    const img = imgRef.current;
    const cart = cartRef.current;
    if (!img || !cart) return;
    try {
      const imgRect = img.getBoundingClientRect();
      const cartRect = cart.getBoundingClientRect();
      const clone = img.cloneNode(true);
      clone.style.position = "fixed";
      clone.style.left = `${imgRect.left}px`;
      clone.style.top = `${imgRect.top}px`;
      clone.style.width = `${imgRect.width}px`;
      clone.style.height = `${imgRect.height}px`;
      clone.style.zIndex = 9999;
      clone.style.borderRadius = "12px";
      clone.style.transition =
        "transform 700ms cubic-bezier(.2,.7,.2,1), opacity 700ms";
      document.body.appendChild(clone);

      const dx =
        cartRect.left + cartRect.width / 2 - (imgRect.left + imgRect.width / 2);
      const dy =
        cartRect.top + cartRect.height / 2 - (imgRect.top + imgRect.height / 2);
      requestAnimationFrame(() => {
        clone.style.transform = `translate(${dx}px, ${dy}px) scale(0.15) rotate(10deg)`;
        clone.style.opacity = "0.6";
      });

      clone.addEventListener(
        "transitionend",
        () => {
          clone.remove();
          setAdded(true);
          setTimeout(() => setAdded(false), 1200);
        },
        { once: true }
      );
    } catch (e) {
      // ignore visual errors
    }
  };

  const handleAddToCart = async () => {
    if (!product) return;
    try {
      await addToCart({ ...product, qty });
      flyToCart();
      navigate("/cart");
    } catch (err) {
      console.warn("Add to cart failed", err);
      alert("Failed to add to cart");
    }
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="container py-5 text-center">
        <h3>Product not found</h3>
        <p className="text-muted">
          The product doesn't exist or couldn't be loaded.
        </p>
        <button
          className="btn btn-outline-primary"
          onClick={() => navigate(-1)}
        >
          <FaChevronLeft className="me-2" /> Go back
        </button>
      </div>
    );
  }

  // defensive defaults
  const rating = Number(product.rating || product.avgRating || 4);
  const images =
    Array.isArray(product.images) && product.images.length
      ? product.images
      : product.image
      ? [product.image]
      : [];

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
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <div className="row g-4">
            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-3 text-center">
                <img
                  ref={imgRef}
                  src={images[0] || "/placeholder.png"}
                  alt={product.name}
                  className="img-fluid rounded-4"
                  style={{
                    maxHeight: 420,
                    objectFit: "contain",
                    width: "100%",
                  }}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "/placeholder.png";
                  }}
                />

                {/* small thumbnails if multiple images */}
                {images.length > 1 && (
                  <div className="d-flex gap-2 justify-content-center mt-3 flex-wrap">
                    {images.map((u, i) => (
                      <button
                        key={u + i}
                        className="btn p-0 border rounded"
                        style={{
                          width: 72,
                          height: 56,
                          overflow: "hidden",
                          background: "#fff",
                        }}
                        onClick={() => {
                          // swap main image
                          const root = document.querySelector(
                            `[src="${images[0]}"]`
                          );
                          // safer approach: set product image state - but to keep component simple we update DOM src
                          const imgEl = imgRef.current;
                          if (imgEl) imgEl.src = u;
                        }}
                        aria-label={`Show image ${i + 1}`}
                      >
                        <img
                          src={u}
                          alt={`${product.name} ${i + 1}`}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = "/placeholder.png";
                          }}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="col-lg-6">
              <div className="card border-0 shadow-sm rounded-4 p-4 h-100">
                <div className="d-flex align-items-center mb-2">
                  <div className="me-3">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <FaStar
                        key={i}
                        style={{
                          color: i < Math.floor(rating) ? "#ffc107" : "#e4e5e9",
                          marginRight: 4,
                        }}
                      />
                    ))}
                  </div>
                  <small className="text-muted">
                    {rating.toFixed(1)}/5 • {product.reviewsCount ?? 0} reviews
                  </small>
                </div>

                <h3 className="fw-bold mb-2">
                  ₹ {product.price || product.mrp || 0}
                </h3>
                <p className="text-muted mb-3">Inclusive of taxes</p>

                <div className="d-flex align-items-center gap-3 mb-3">
                  <label className="mb-0">Qty</label>
                  <input
                    type="number"
                    className="form-control"
                    style={{ width: 100 }}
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
                    onClick={handleAddToCart}
                  >
                    <FaCartPlus className="me-2" /> Add to Cart
                  </button>
                  <Link
                    to="/cart"
                    className="btn btn-outline-warning btn-lg rounded-pill"
                  >
                    ⚡ Buy Now
                  </Link>
                </div>

                <div className="mt-4">
                  <h6 className="fw-semibold">Highlights</h6>
                  <ul className="ms-3">
                    {(product.highlights || []).slice(0, 5).map((h, i) => (
                      <li key={i} className="text-muted">
                        {h}
                      </li>
                    ))}
                    {!(product.highlights || []).length && (
                      <li className="text-muted">No highlights available.</li>
                    )}
                  </ul>
                </div>

                <div className="row g-3 mt-3 text-muted small">
                  <div className="col-6">
                    <FaTruck className="me-2 text-success" /> Free Delivery
                  </div>
                  <div className="col-6">
                    <FaExchangeAlt className="me-2 text-warning" /> 7-Day
                    Replacement
                  </div>
                  <div className="col-6">
                    <FaShieldAlt className="me-2 text-primary" /> 1-Year
                    Warranty
                  </div>
                </div>

                <div className="mt-4">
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
                  <a
                    href="tel:+919843515552"
                    className="btn btn-outline-success"
                  >
                    <FaPhoneAlt className="me-2" /> Contact Support
                  </a>
                </div>

                <div className="mt-4 text-muted small">
                  <p className="mb-1">
                    SKU: {product.sku || product._id || product.id}
                  </p>
                  <p className="mb-0">
                    Category: {product.category || "Domestic Spares"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* description and specs */}
        <div className="row mt-5">
          <div className="col-12">
            <div className="card border-0 shadow-sm p-3">
              <h5 className="mb-3">Product Description</h5>
              <p className="text-muted">
                {product.description || "No description available."}
              </p>

              {product.specs && (
                <>
                  <h6 className="mt-3">Specifications</h6>
                  <table className="table table-borderless">
                    <tbody>
                      {Object.entries(product.specs).map(([k, v]) => (
                        <tr key={k}>
                          <td
                            style={{ width: 220 }}
                            className="text-muted text-capitalize"
                          >
                            {k.replace(/_/g, " ")}
                          </td>
                          <td>{String(v)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* small cart anchor for fly animation */}
      <div
        ref={cartRef}
        style={{
          position: "fixed",
          right: 18,
          top: 18,
          width: 48,
          height: 48,
          pointerEvents: "none",
          zIndex: 2000,
        }}
      />
      {added && (
        <div style={{ position: "fixed", right: 18, top: 80, zIndex: 2000 }}>
          <div className="badge bg-success p-2">✓ Added</div>
        </div>
      )}
    </div>
  );
}

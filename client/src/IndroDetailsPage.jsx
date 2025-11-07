// client/src/IndroDetailsPage.jsx
import axios from "axios";
import { useEffect, useRef, useState } from "react";
import {
  FaExchangeAlt,
  FaHeart,
  FaShieldAlt,
  FaShoppingCart,
  FaStar,
  FaTruck,
} from "react-icons/fa";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "./CartContext";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

function makeUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${u}`;
  return `${API_BASE.replace(/\/$/, "")}/${u.replace(/^\/+/, "")}`;
}

export default function IndroDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ avgRating: 0, count: 0 });
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [form, setForm] = useState({ username: "", rating: 5, comment: "" });
  const [btnState, setBtnState] = useState("idle");
  const [wishlist, setWishlist] = useState(false);
  const [addedToast, setAddedToast] = useState(false);

  const imgRef = useRef(null);
  const cartRef = useRef(null);

  // fetch product once
  const loadProduct = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/api/products/id/${id}`);
      const p = res.data;
      if (p) {
        if (Array.isArray(p.images)) p.images = p.images.map((u) => makeUrl(u));
        if (p.image) p.image = makeUrl(p.image);
      }
      setProduct(p);
    } catch (err) {
      console.error("Failed to load product:", err);
      setProduct(null);
    } finally {
      setLoading(false);
    }
  };

  // reviews (best-effort)
  const fetchReviews = async () => {
    setLoadingReviews(true);
    try {
      const listPromise = axios
        .get(`${API_BASE}/api/products/${id}/reviews`)
        .catch(() => ({ data: [] }));
      const sumPromise = axios
        .get(`${API_BASE}/api/products/${id}/reviews/summary`)
        .catch(() => ({ data: { avgRating: 0, count: 0 } }));
      const [listRes, sumRes] = await Promise.all([listPromise, sumPromise]);
      setReviews(
        Array.isArray(listRes.data) ? listRes.data : listRes.data || []
      );
      setSummary(sumRes.data || { avgRating: 0, count: 0 });
    } catch (err) {
      console.warn("fetchReviews error", err);
      setReviews([]);
      setSummary({ avgRating: 0, count: 0 });
    } finally {
      setLoadingReviews(false);
    }
  };

  useEffect(() => {
    loadProduct();
    fetchReviews();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // review submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.comment.trim()) return;
    setBtnState("loading");
    try {
      await axios.post(`${API_BASE}/api/products/${id}/reviews`, {
        username: form.username.trim(),
        rating: Number(form.rating),
        comment: form.comment.trim(),
      });
      setForm({ username: "", rating: 5, comment: "" });
      await fetchReviews();
      setBtnState("success");
      setTimeout(() => setBtnState("idle"), 1400);
    } catch (err) {
      console.error("Submit review error:", err?.response?.data || err.message);
      setBtnState("idle");
      alert("Failed to submit review.");
    }
  };

  // fly-to-cart animation
  const flyToCart = () => {
    const img = imgRef.current;
    const cart = cartRef.current;
    if (!img || !cart) return;
    const imgRect = img.getBoundingClientRect();
    const cartRect = cart.getBoundingClientRect();

    const clone = img.cloneNode(true);
    clone.style.position = "fixed";
    clone.style.left = `${imgRect.left}px`;
    clone.style.top = `${imgRect.top}px`;
    clone.style.width = `${imgRect.width}px`;
    clone.style.height = `${imgRect.height}px`;
    clone.style.zIndex = "9999";
    clone.style.borderRadius = "12px";
    clone.style.transition =
      "transform 700ms cubic-bezier(.2,.7,.2,1), opacity 700ms";
    document.body.appendChild(clone);

    const dx =
      cartRect.left + cartRect.width / 2 - (imgRect.left + imgRect.width / 2);
    const dy =
      cartRect.top + cartRect.height / 2 - (imgRect.top + imgRect.height / 2);

    requestAnimationFrame(() => {
      clone.style.transform = `translate(${dx}px, ${dy}px) scale(0.12) rotate(8deg)`;
      clone.style.opacity = "0.6";
    });

    clone.addEventListener(
      "transitionend",
      () => {
        clone.remove();
        try {
          cart.classList.add("cart-pulse");
          setTimeout(() => cart.classList.remove("cart-pulse"), 500);
        } catch (e) {}
        setAddedToast(true);
        setTimeout(() => setAddedToast(false), 1200);
      },
      { once: true }
    );
  };

  const onAddToCart = async () => {
    if (!product) return;
    try {
      await addToCart(product);
      flyToCart();
    } catch (err) {
      console.warn("addToCart failed", err);
      // fallback behaviour: navigate to cart directly
      navigate("/cart");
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
        <h2 className="mb-3">Product not found</h2>
        <p className="text-muted">
          The product you’re looking for doesn’t exist.
        </p>
        <button
          className="btn btn-outline-primary mt-2"
          onClick={() => navigate(-1)}
        >
          ← Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="container py-5">
      {/* small styles used for animation & controls */}
      <style>{`
        .cart-fab { position: fixed; top: 18px; right: 18px; width:52px; height:52px; display:flex; align-items:center; justify-content:center; background:#0d6efd; color:#fff; border-radius:50%; box-shadow:0 6px 16px rgba(0,0,0,.15); z-index:1050; cursor:pointer; transition:transform .12s ease; }
        .cart-pulse { animation: pulse 0.5s ease; }
        @keyframes pulse { 0%{transform:scale(1)} 50%{transform:scale(1.12)} 100%{transform:scale(1)} }
        .added-toast { position: fixed; top: 90px; right: 18px; background:#198754; color:#fff; padding:10px 14px; border-radius:999px; box-shadow:0 6px 16px rgba(0,0,0,.15); z-index:1050; font-weight:600; opacity:.95; }
        .img-wrap { position: relative; display:block; background:#fff; border-radius:12px; padding:12px; }
        .wish-btn { position:absolute; top:12px; right:12px; width:44px; height:44px; border-radius:50%; display:flex; align-items:center; justify-content:center; background:#fff; color:#dc3545; border:0; box-shadow:0 4px 12px rgba(0,0,0,.12); z-index:1060; transition: transform .15s ease; }
        .wish-btn:hover { transform:scale(1.05); } .wish-btn.active{ background:#dc3545; color:#fff;}
        @media (max-width: 576px){ .added-toast{ top:170px; right:14px } }
      `}</style>

      {/* cart fab (for animation target) */}
      <button
        ref={cartRef}
        className="cart-fab"
        aria-label="Open cart"
        onClick={() => navigate("/cart")}
      >
        <FaShoppingCart />
      </button>

      {addedToast && <div className="added-toast">✓ Added to cart</div>}

      <div className="row align-items-start g-4">
        <div className="col-lg-6">
          <div className="img-wrap text-center shadow-sm">
            <img
              ref={imgRef}
              src={
                (product.images && product.images[0]) ||
                product.image ||
                "/placeholder.png"
              }
              alt={product.name}
              className="img-fluid rounded-4"
              style={{ maxHeight: 480, objectFit: "contain", width: "100%" }}
              onError={(e) => {
                // one-time fallback to avoid infinite onerror loop & flicker
                e.currentTarget.onerror = null;
                e.currentTarget.src = "/placeholder.png";
              }}
            />

            <button
              type="button"
              className={`wish-btn ${wishlist ? "active" : ""}`}
              aria-pressed={wishlist}
              onClick={() => setWishlist((v) => !v)}
              title={wishlist ? "In wishlist" : "Add to wishlist"}
            >
              <FaHeart />
            </button>
          </div>
        </div>

        <div className="col-lg-6">
          <h2 className="fw-bold mb-2">{product.name}</h2>

          <div className="d-flex align-items-center mb-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <FaStar
                key={i}
                style={{
                  marginRight: 4,
                  color:
                    i < Math.round(summary.avgRating || product.rating || 4)
                      ? "#ffc107"
                      : "#e4e5e9",
                }}
              />
            ))}
            <small className="text-muted ms-2">
              {(summary.avgRating || product.rating || 4).toFixed(1)}/5 •{" "}
              {summary.count || 0} reviews
            </small>
          </div>

          <div className="d-flex align-items-end gap-3">
            <p className="text-primary fw-bold display-6 mb-0">
              ₹ {product.price || product.mrp || 0}
            </p>
            <span className="text-muted">
              MRP: <del>₹ {Number(product.price || 0) + 2000}</del>
            </span>
            <span className="text-success fw-semibold">Save ₹ 2000</span>
          </div>

          <p className="text-muted mt-3">{product.description}</p>

          <div className="d-flex flex-wrap gap-3 mt-3">
            <button className="btn btn-success btn-lg" onClick={onAddToCart}>
              🛒 Add to Cart
            </button>
            <Link to="/cart" className="btn btn-warning btn-lg">
              ⚡ Buy Now
            </Link>
            <button
              className="btn btn-outline-primary btn-lg"
              onClick={() => navigate(-1)}
            >
              ← Back
            </button>
          </div>

          <div className="mt-4">
            <h5 className="fw-semibold">Key Highlights</h5>
            <ul className="list-unstyled ms-2">
              {(product.highlights || []).length === 0 ? (
                <li className="text-muted">No highlights available</li>
              ) : (
                (product.highlights || []).map((h, i) => (
                  <li key={i}>✅ {h}</li>
                ))
              )}
            </ul>
          </div>

          <div className="row g-3 mt-2 text-muted">
            <div className="col-12 col-md-4">
              <FaTruck className="me-2 text-success" /> Free Delivery
            </div>
            <div className="col-12 col-md-4">
              <FaExchangeAlt className="me-2 text-warning" /> 7-Day Replacement
            </div>
            <div className="col-12 col-md-4">
              <FaShieldAlt className="me-2 text-primary" /> 1-Year Warranty
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5">
        <h3 className="mb-3">Customer Reviews</h3>

        <form
          onSubmit={handleSubmit}
          className="mb-4 p-3 shadow-sm rounded bg-light"
        >
          <div className="row g-2">
            <div className="col-md-4">
              <input
                type="text"
                className="form-control"
                placeholder="Your Name"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
            </div>
            <div className="col-md-8 d-flex align-items-center">
              <span className="me-2">Your Rating:</span>
              {[1, 2, 3, 4, 5].map((r) => (
                <FaStar
                  key={r}
                  size={22}
                  onClick={() => setForm({ ...form, rating: r })}
                  style={{
                    cursor: "pointer",
                    marginRight: 6,
                    color: form.rating >= r ? "#ffc107" : "#e4e5e9",
                  }}
                />
              ))}
              <span className="ms-2 text-muted">{form.rating}/5</span>
            </div>
          </div>

          <div className="mt-2">
            <textarea
              className="form-control"
              placeholder="Write your review..."
              rows={3}
              value={form.comment}
              onChange={(e) => setForm({ ...form, comment: e.target.value })}
              required
            />
          </div>

          <div className="mt-3">
            <button
              type="submit"
              className={`btn btn-primary ${
                btnState === "loading" ? "disabled" : ""
              }`}
            >
              {btnState === "idle" && "Submit Review"}
              {btnState === "loading" && (
                <span
                  className="spinner-border spinner-border-sm me-2"
                  role="status"
                />
              )}
              {btnState === "success" && "✓ Submitted"}
            </button>
          </div>
        </form>

        {loadingReviews ? (
          <p>Loading reviews…</p>
        ) : reviews.length === 0 ? (
          <p className="text-muted">No reviews yet. Be the first to review!</p>
        ) : (
          <ul className="list-group">
            {reviews.map((rev) => (
              <li
                key={rev._id || `${rev.username}-${rev.createdAt}`}
                className="list-group-item"
              >
                <div className="d-flex justify-content-between">
                  <strong>{rev.username}</strong>
                  <div>
                    {Array.from({ length: rev.rating }).map((_, i) => (
                      <FaStar key={i} size={16} color="#ffc107" />
                    ))}
                  </div>
                </div>
                <div className="text-muted small">
                  {rev.createdAt
                    ? new Date(rev.createdAt).toLocaleString()
                    : ""}
                </div>
                <div className="mt-1">{rev.comment}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

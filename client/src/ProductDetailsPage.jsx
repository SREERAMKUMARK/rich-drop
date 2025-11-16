// client/src/ProductDetailsPage.jsx
import { useEffect, useRef, useState } from "react";
import {
  FaChevronLeft,
  FaExchangeAlt,
  FaFilePdf,
  FaShieldAlt,
  FaShoppingCart,
  FaStar,
  FaTruck,
} from "react-icons/fa";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "./CartContext";
import api from "./api"; // use central axios instance (make sure client/src/api.js exists)

const API_BASE = (api && api.defaults && api.defaults.baseURL) || import.meta.env.VITE_API_BASE || "http://localhost:3001";

/** normalize image paths coming from server */
function makeUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^data:/i.test(u)) return u;
  if (/^https?:\/\//i.test(u)) return u;

  // ensure single leading slash for server-rooted paths
  let cleaned = String(u || "");
  cleaned = cleaned.replace(/^\/+/, "/");

  // If api.defaults.baseURL exists, use it; else fallback to API_BASE constant
  const base = (api && api.defaults && api.defaults.baseURL) ? api.defaults.baseURL.replace(/\/$/, "") : API_BASE.replace(/\/$/, "");
  // if cleaned already starts with "/uploads" or any path, prefix with base
  if (cleaned.startsWith("/")) {
    return `${base}${cleaned}`;
  }
  return `${base}/${cleaned}`;
}

export default function ProductDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const imgRef = useRef(null);
  const cartRef = useRef(null);

  const [product, setProduct] = useState(null);
  const [mainImage, setMainImage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ avgRating: 0, count: 0 });
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [addedToast, setAddedToast] = useState(false);
  const [buttonState, setButtonState] = useState("idle");
  const [form, setForm] = useState({ username: "", rating: 5, comment: "" });

  useEffect(() => {
    let mounted = true;

    async function tryFetchProduct() {
      setLoading(true);
      if (!id) {
        if (mounted) {
          setProduct(null);
          setLoading(false);
        }
        return;
      }

      // helper to normalize found product and set state
      const normalizeAndSet = (p) => {
        if (!p) return null;
        const copy = { ...p };

        // unify image fields
        if (!Array.isArray(copy.images) && copy.image) copy.images = [copy.image];
        if (!Array.isArray(copy.images)) copy.images = [];

        // normalize images
        copy.images = copy.images.map(makeUrl);
        copy.image = copy.image ? makeUrl(copy.image) : copy.images[0] || "/placeholder.png";

        return copy;
      };

      try {
        // Attempt 1: explicit id endpoint (preferred)
        try {
          const res = await api.get(`/api/products/id/${encodeURIComponent(id)}`);
          const p = res?.data;
          if (p) {
            const normalized = normalizeAndSet(p);
            if (mounted) {
              setProduct(normalized);
              setMainImage((Array.isArray(normalized.images) && normalized.images[0]) || normalized.image || "/placeholder.png");
              setLoading(false);
            }
            return;
          }
        } catch (e) {
          // not fatal — try next
          // console.debug("products/id/:id failed", e);
        }

        // Attempt 2: REST-style GET /api/products/:id
        try {
          const res2 = await api.get(`/api/products/${encodeURIComponent(id)}`);
          const p2 = res2?.data;
          if (p2) {
            const normalized = normalizeAndSet(p2);
            if (mounted) {
              setProduct(normalized);
              setMainImage((Array.isArray(normalized.images) && normalized.images[0]) || normalized.image || "/placeholder.png");
              setLoading(false);
            }
            return;
          }
        } catch (e) {
          // continue
          // console.debug("GET /api/products/:id failed", e);
        }

        // Attempt 3: query style /api/products?id=...
        try {
          const q = await api.get(`/api/products`, { params: { id } });
          const qData = q?.data;
          if (Array.isArray(qData)) {
            const found = qData[0];
            if (found) {
              const normalized = normalizeAndSet(found);
              if (mounted) {
                setProduct(normalized);
                setMainImage((Array.isArray(normalized.images) && normalized.images[0]) || normalized.image || "/placeholder.png");
                setLoading(false);
              }
              return;
            }
          } else if (qData && (qData.items || qData.data)) {
            const arr = qData.items || qData.data || [];
            if (arr.length) {
              const normalized = normalizeAndSet(arr[0]);
              if (mounted) {
                setProduct(normalized);
                setMainImage((Array.isArray(normalized.images) && normalized.images[0]) || normalized.image || "/placeholder.png");
                setLoading(false);
              }
              return;
            }
          }
        } catch (e) {
          // continue
          // console.debug("/api/products?id= failed", e);
        }

        // Attempt 4: fetch all products and scan by _id or id (fallback)
        try {
          const allRes = await api.get("/api/products");
          const list = Array.isArray(allRes.data) ? allRes.data : allRes.data?.items || allRes.data?.data || [];
          const found = list.find((x) => String(x._id) === String(id) || String(x.id) === String(id));
          if (found) {
            const normalized = normalizeAndSet(found);
            if (mounted) {
              setProduct(normalized);
              setMainImage((Array.isArray(normalized.images) && normalized.images[0]) || normalized.image || "/placeholder.png");
              setLoading(false);
            }
            return;
          }
        } catch (e) {
          // console.warn("fetch all products fallback failed", e);
        }

        // not found
        console.warn(`Product not found for id: ${id} (checked multiple endpoints)`);
        if (mounted) {
          setProduct(null);
          setLoading(false);
        }
      } catch (err) {
        console.error("Product fetch error:", err);
        if (mounted) {
          setProduct(null);
          setLoading(false);
        }
      }
    }

    tryFetchProduct();

    return () => {
      mounted = false;
    };
  }, [id]);

  // reviews loader (best-effort)
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoadingReviews(true);
      if (!id) {
        if (mounted) {
          setReviews([]);
          setSummary({ avgRating: 0, count: 0 });
          setLoadingReviews(false);
        }
        return;
      }

      try {
        const [listRes, sumRes] = await Promise.all([
          api.get(`/api/products/${encodeURIComponent(id)}/reviews`).catch(() => ({ data: [] })),
          api.get(`/api/products/${encodeURIComponent(id)}/reviews/summary`).catch(() => ({ data: { avgRating: 0, count: 0 } })),
        ]);

        if (!mounted) return;

        setReviews(Array.isArray(listRes.data) ? listRes.data : listRes.data || []);
        setSummary(sumRes.data || { avgRating: 0, count: 0 });
      } catch (err) {
        if (mounted) {
          setReviews([]);
          setSummary({ avgRating: 0, count: 0 });
        }
      } finally {
        if (mounted) setLoadingReviews(false);
      }
    })();

    return () => (mounted = false);
  }, [id]);

  // fly to cart animation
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
      clone.style.zIndex = "9999";
      clone.style.borderRadius = "12px";
      clone.style.transition = "transform 700ms cubic-bezier(.2,.7,.2,1), opacity 700ms";
      document.body.appendChild(clone);

      const dx = cartRect.left + cartRect.width / 2 - (imgRect.left + imgRect.width / 2);
      const dy = cartRect.top + cartRect.height / 2 - (imgRect.top + imgRect.height / 2);

      requestAnimationFrame(() => {
        clone.style.transform = `translate(${dx}px, ${dy}px) scale(0.15) rotate(10deg)`;
        clone.style.opacity = "0.6";
      });

      clone.addEventListener(
        "transitionend",
        () => {
          clone.remove();
          cart.classList.add("cart-pulse");
          setTimeout(() => cart.classList.remove("cart-pulse"), 500);
          setAddedToast(true);
          setTimeout(() => setAddedToast(false), 1200);
        },
        { once: true }
      );
    } catch (e) {
      // ignore
    }
  };

  const onAddToCart = async () => {
    if (!product) return;
    try {
      await addToCart(product);
      flyToCart();
      navigate("/cart");
    } catch (err) {
      console.warn("addToCart failed", err);
      alert("Failed to add to cart");
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.comment.trim()) return;
    setButtonState("loading");
    try {
      await api.post(`/api/products/${encodeURIComponent(id)}/reviews`, {
        username: form.username.trim(),
        rating: Number(form.rating),
        comment: form.comment.trim(),
      }).catch(() => {});

      setForm({ username: "", rating: 5, comment: "" });

      // refresh reviews
      try {
        const [listRes, sumRes] = await Promise.all([
          api.get(`/api/products/${encodeURIComponent(id)}/reviews`).catch(() => ({ data: [] })),
          api.get(`/api/products/${encodeURIComponent(id)}/reviews/summary`).catch(() => ({ data: { avgRating: 0, count: 0 } })),
        ]);
        setReviews(Array.isArray(listRes.data) ? listRes.data : listRes.data || []);
        setSummary(sumRes.data || { avgRating: 0, count: 0 });
      } catch (e) {}

      setButtonState("success");
      setTimeout(() => setButtonState("idle"), 1500);
    } catch (err) {
      console.error("Submit review failed", err?.response?.data || err.message);
      setButtonState("idle");
      alert("Failed to submit review");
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
        <p className="text-muted">The product you’re looking for doesn’t exist or could not be loaded.</p>
        <button className="btn btn-outline-primary mt-2" onClick={() => navigate(-1)}>
          <FaChevronLeft className="me-2" /> Go Back
        </button>
      </div>
    );
  }

  // images array and defensive rating
  const images = Array.isArray(product.images) && product.images.length ? product.images : product.image ? [product.image] : [];
  const rating = Number(product.rating || summary.avgRating || 4);

  return (
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }}>
      <div className="bg-white shadow-sm py-3 sticky-top">
        <div className="container d-flex justify-content-between align-items-center">
          <div>
            <button className="btn btn-link text-decoration-none" onClick={() => navigate(-1)}>
              <FaChevronLeft /> Back
            </button>
          </div>
          <h5 className="m-0 fw-bold">{product.name}</h5>
          <div />
        </div>
      </div>

      <div className="container py-5">
        <div className="row g-4">
          <div className="col-lg-6">
            <div className="card border-0 shadow-sm rounded-4 p-3 text-center">
              <img
                ref={imgRef}
                src={mainImage || images[0] || "/placeholder.png"}
                alt={product.name}
                className="img-fluid rounded-4"
                style={{ maxHeight: 420, objectFit: "contain", width: "100%" }}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = "/placeholder.png";
                }}
              />

              {images.length > 1 && (
                <div className="d-flex gap-2 justify-content-center mt-3 flex-wrap">
                  {images.map((u, i) => (
                    <button key={`${u}-${i}`} className="btn p-0 border rounded" style={{ width: 72, height: 56, overflow: "hidden", background: "#fff" }} onClick={() => setMainImage(u)} aria-label={`Show image ${i + 1}`}>
                      <img src={u} alt={`${product.name} ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/placeholder.png"; }} />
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
                    <FaStar key={i} style={{ color: i < Math.floor(rating) ? "#ffc107" : "#e4e5e9", marginRight: 4 }} />
                  ))}
                </div>
                <small className="text-muted">{rating.toFixed(1)}/5 • {summary.count || 0} reviews</small>
              </div>

              <h3 className="fw-bold mb-2">₹ {product.price || product.mrp || 0}</h3>
              <p className="text-muted mb-3">Inclusive of taxes</p>

              <div className="d-grid gap-2 mb-3">
                <button className="btn btn-primary btn-lg rounded-pill" onClick={onAddToCart}>
                  <FaShoppingCart className="me-2" /> Add to Cart
                </button>
                <Link to="/cart" className="btn btn-outline-warning btn-lg rounded-pill">⚡ Buy Now</Link>
              </div>

              <div className="mt-3">
                <h6 className="fw-semibold">Highlights</h6>
                <ul className="ms-3">
                  {(product.highlights || []).length ? (product.highlights || []).map((h, i) => <li key={i} className="text-muted">{h}</li>) : <li className="text-muted">No highlights available.</li>}
                </ul>
              </div>

              <div className="row g-3 mt-3 text-muted small">
                <div className="col-12 col-md-4"><FaTruck className="me-2 text-success" /> Free Delivery</div>
                <div className="col-12 col-md-4"><FaExchangeAlt className="me-2 text-warning" /> 7-Day Replacement</div>
                <div className="col-12 col-md-4"><FaShieldAlt className="me-2 text-primary" /> 1-Year Warranty</div>
              </div>

              <div className="mt-4">
                {product.manual && <a href={product.manual} target="_blank" rel="noreferrer" className="btn btn-outline-secondary me-2"><FaFilePdf className="me-2" /> Download Manual</a>}
                <a href="tel:+919843515552" className="btn btn-outline-success">Contact Support</a>
              </div>

              <div className="mt-4 text-muted small">
                <p className="mb-1">SKU: {product.sku || product._id || product.id}</p>
                <p className="mb-0">Category: {product.category || "Domestic RO"}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Description & Specs */}
        <div className="row mt-5">
          <div className="col-12">
            <div className="card border-0 shadow-sm p-3">
              <h5 className="mb-3">Product Description</h5>
              <p className="text-muted">{product.description || "No description available."}</p>

              {product.specs && (
                <>
                  <h6 className="mt-3">Specifications</h6>
                  <table className="table table-borderless">
                    <tbody>
                      {Object.entries(product.specs).map(([k, v]) => (
                        <tr key={k}>
                          <td style={{ width: 220 }} className="text-muted text-capitalize">{k.replace(/_/g, " ")}</td>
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

        {/* Reviews */}
        <div className="mt-5">
          <h3 className="mb-3">Customer Reviews</h3>

          <form onSubmit={handleSubmitReview} className="mb-4 p-3 shadow-sm rounded bg-light">
            <div className="row g-2">
              <div className="col-md-4">
                <input type="text" className="form-control" placeholder="Your Name" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
              </div>
              <div className="col-md-8 d-flex align-items-center">
                <span className="me-2">Your Rating:</span>
                {[1, 2, 3, 4, 5].map((r) => (
                  <FaStar key={r} size={20} onClick={() => setForm({ ...form, rating: r })} style={{ cursor: "pointer", marginRight: 6, color: form.rating >= r ? "#ffc107" : "#e4e5e9" }} />
                ))}
                <span className="ms-2 text-muted">{form.rating}/5</span>
              </div>
            </div>

            <div className="mt-2">
              <textarea className="form-control" placeholder="Write your review..." rows={3} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} required />
            </div>

            <div className="mt-3">
              <button type="submit" className={`btn btn-primary ${buttonState === "loading" ? "disabled" : ""}`}>
                {buttonState === "idle" && "Submit Review"}
                {buttonState === "loading" && <span className="spinner-border spinner-border-sm text-light" role="status" />}
                {buttonState === "success" && "✓ Submitted"}
              </button>
            </div>
          </form>

          {loadingReviews ? <p>Loading reviews…</p> : reviews.length === 0 ? <p className="text-muted">No reviews yet.</p> : (
            <ul className="list-group">
              {reviews.map((rev) => (
                <li key={rev._id || `${rev.username}-${rev.createdAt}`} className="list-group-item">
                  <div className="d-flex justify-content-between">
                    <strong>{rev.username}</strong>
                    <div>{Array.from({ length: rev.rating }).map((_, i) => <FaStar key={i} size={14} color="#ffc107" />)}</div>
                  </div>
                  <div className="text-muted small">{rev.createdAt ? new Date(rev.createdAt).toLocaleString() : ""}</div>
                  <div className="mt-1">{rev.comment}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* floating cart anchor used for fly animation */}
      <div ref={cartRef} style={{ position: "fixed", right: 18, top: 18, width: 48, height: 48, pointerEvents: "none", zIndex: 2000 }} />
      {addedToast && (
        <div style={{ position: "fixed", right: 18, top: 80, zIndex: 2000 }}>
          <div className="badge bg-success p-2">✓ Added</div>
        </div>
      )}
    </div>
  );
}

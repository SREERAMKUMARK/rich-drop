// client/src/disProductDetailsPage.jsx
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
import api from "./api";               // <-- use shared axios instance
import makeUrl from "./utils/makeUrl"; // <-- unified URL builder

export default function DisProductDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [mainImage, setMainImage] = useState("/placeholder.png");
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ avgRating: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingReviews, setLoadingReviews] = useState(true);

  const [form, setForm] = useState({ username: "", rating: 5, comment: "" });
  const [buttonState, setButtonState] = useState("idle");

  const [wishlist, setWishlist] = useState(false);
  const [addedToast, setAddedToast] = useState(false);

  const imgRef = useRef(null);
  const cartRef = useRef(null);

  // ===============================
  // Load product details
  // ===============================
  const loadProduct = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/api/products/id/${id}`);
      const p = res.data;

      if (!p) {
        setProduct(null);
        return;
      }

      // --- Normalize images ---
      let imgs = [];

      if (Array.isArray(p.images) && p.images.length > 0) {
        imgs = p.images.map((u) => makeUrl(u));
      } else if (p.image) {
        imgs = [makeUrl(p.image)];
      }

      if (imgs.length === 0) imgs = ["/placeholder.png"];

      p.images = imgs;
      p.image = imgs[0];

      p.price = p.price ?? p.mrp ?? 0;
      p.stock = p.stock ?? 0;

      setProduct(p);
      setMainImage(p.image);
    } catch (err) {
      console.error("Failed to load product:", err?.response?.data || err.message);
      setProduct(null);
    } finally {
      setLoading(false);
    }
  };

  // ===============================
  // Load reviews
  // ===============================
  const fetchReviews = async () => {
    setLoadingReviews(true);
    try {
      const [listRes, sumRes] = await Promise.all([
        api.get(`/api/products/${id}/reviews`).catch(() => ({ data: [] })),
        api.get(`/api/products/${id}/reviews/summary`).catch(() => ({
          data: { avgRating: 0, count: 0 },
        })),
      ]);

      setReviews(Array.isArray(listRes.data) ? listRes.data : []);
      setSummary(sumRes.data);
    } catch (err) {
      console.warn("Review loading failed:", err);
      setReviews([]);
      setSummary({ avgRating: 0, count: 0 });
    } finally {
      setLoadingReviews(false);
    }
  };

  useEffect(() => {
    loadProduct();
    fetchReviews();
  }, [id]);

  // ===============================
  // Review submit
  // ===============================
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.comment.trim()) return;

    setButtonState("loading");
    try {
      await api.post(`/api/products/${id}/reviews`, {
        username: form.username.trim(),
        rating: Number(form.rating),
        comment: form.comment.trim(),
      });

      setForm({ username: "", rating: 5, comment: "" });
      await fetchReviews();
      setButtonState("success");
      setTimeout(() => setButtonState("idle"), 1500);
    } catch (err) {
      console.error("Review submit error:", err?.response?.data || err.message);
      setButtonState("idle");
      alert("Unable to submit review.");
    }
  };

  // ===============================
  // Add to Cart → Animation
  // ===============================
  const flyToCart = () => {
    const img = imgRef.current;
    const cart = cartRef.current;
    if (!img || !cart) return;

    const imgRect = img.getBoundingClientRect();
    const cartRect = cart.getBoundingClientRect();

    const clone = img.cloneNode(true);
    clone.style.position = "fixed";
    clone.style.left = imgRect.left + "px";
    clone.style.top = imgRect.top + "px";
    clone.style.width = imgRect.width + "px";
    clone.style.height = imgRect.height + "px";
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
      clone.style.transform = `translate(${dx}px, ${dy}px) scale(0.1) rotate(10deg)`;
      clone.style.opacity = "0.5";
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
  };

  const onAddToCart = async () => {
    if (!product) return;
    try {
      await addToCart({
        ...product,
        id: product._id || product.id,
        quantity: 1,
      });
      flyToCart();
    } catch (err) {
      console.warn("Add to cart failed:", err);
      alert("Unable to add item to cart.");
    }
  };

  // ===============================
  // UI
  // ===============================
  if (loading)
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary"></div>
      </div>
    );

  if (!product)
    return (
      <div className="container py-5 text-center">
        <h2>Product not found</h2>
        <button className="btn btn-outline-primary" onClick={() => navigate(-1)}>
          ← Go Back
        </button>
      </div>
    );

  return (
    <div className="container py-5">
      {/* Cart FAB */}
      <button ref={cartRef} className="cart-fab" onClick={() => navigate("/cart")}>
        <FaShoppingCart />
      </button>
      {addedToast && <div className="added-toast">✓ Added to cart</div>}

      <div className="row g-4 align-items-start">
        {/* ------------------ LEFT: IMAGE ------------------ */}
        <div className="col-lg-6">
          <div className="img-wrap bg-white rounded-4 shadow-sm p-3 text-center">
            <img
              ref={imgRef}
              src={mainImage}
              className="img-fluid rounded-4"
              style={{ maxHeight: 480, objectFit: "contain" }}
              onError={(e) => (e.currentTarget.src = "/placeholder.png")}
            />

            <button
              className={`wish-btn ${wishlist ? "active" : ""}`}
              onClick={() => setWishlist(!wishlist)}
            >
              <FaHeart />
            </button>

            {product.images.length > 1 && (
              <div className="d-flex justify-content-center gap-2 mt-3 flex-wrap">
                {product.images.map((u, i) => (
                  <button
                    key={i}
                    className="btn p-0 border rounded"
                    style={{ width: 72, height: 56 }}
                    onClick={() => setMainImage(u)}
                  >
                    <img src={u} className="w-100 h-100" style={{ objectFit: "cover" }} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ------------------ RIGHT: INFO ------------------ */}
        <div className="col-lg-6">
          <h2 className="fw-bold">{product.name}</h2>

          <div className="d-flex align-items-center mb-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <FaStar
                key={i}
                color={i < Math.round(summary.avgRating || product.rating || 4) ? "#ffc107" : "#ccc"}
              />
            ))}
            <small className="text-muted ms-2">
              {(summary.avgRating || product.rating || 4).toFixed(1)} / 5 •{" "}
              {summary.count} reviews
            </small>
          </div>

          <h3 className="text-primary fw-bold">₹ {product.price}</h3>
          <p className="text-muted">{product.description}</p>

          <div className="d-flex gap-3 mt-3">
            <button className="btn btn-success btn-lg" onClick={onAddToCart}>
              🛒 Add to Cart
            </button>
            <Link className="btn btn-warning btn-lg" to="/cart">
              ⚡ Buy Now
            </Link>
          </div>

          <div className="row g-3 mt-4 text-muted">
            <div className="col-md-4">
              <FaTruck className="me-2 text-success" /> Free Delivery
            </div>
            <div className="col-md-4">
              <FaExchangeAlt className="me-2 text-warning" /> 7-Day Replacement
            </div>
            <div className="col-md-4">
              <FaShieldAlt className="me-2 text-primary" /> 1-Year Warranty
            </div>
          </div>
        </div>
      </div>

      {/* ------------------ REVIEWS ------------------ */}
      <div className="mt-5">
        <h3>Customer Reviews</h3>

        {/* Review Form */}
        <form className="p-3 bg-light rounded shadow-sm" onSubmit={handleSubmit}>
          <div className="row g-2">
            <div className="col-md-4">
              <input
                className="form-control"
                placeholder="Your name"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                required
              />
            </div>

            <div className="col-md-8 d-flex align-items-center">
              <span className="me-2">Your rating:</span>
              {Array.from({ length: 5 }).map((_, r) => (
                <FaStar
                  key={r}
                  size={22}
                  onClick={() => setForm({ ...form, rating: r + 1 })}
                  style={{
                    cursor: "pointer",
                    color: form.rating >= r + 1 ? "#ffc107" : "#ccc",
                    marginRight: 6,
                  }}
                />
              ))}
            </div>
          </div>

          <textarea
            rows={3}
            className="form-control mt-2"
            placeholder="Write your review..."
            value={form.comment}
            onChange={(e) => setForm({ ...form, comment: e.target.value })}
            required
          ></textarea>

          <button
            type="submit"
            className={`btn btn-primary mt-3 review-btn ${buttonState}`}
            disabled={buttonState === "loading" || buttonState === "success"}
          >
            {buttonState === "idle" && "Submit Review"}
            {buttonState === "loading" && <div className="spinner-border text-light"></div>}
            {buttonState === "success" && "✓ Submitted"}
          </button>
        </form>

        {/* Review List */}
        <div className="mt-4">
          {loadingReviews ? (
            <p>Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="text-muted">No reviews yet. Be the first!</p>
          ) : (
            <ul className="list-group">
              {reviews.map((rev) => (
                <li key={rev._id} className="list-group-item">
                  <strong>{rev.username}</strong>
                  <div>
                    {Array.from({ length: rev.rating }).map((_, i) => (
                      <FaStar key={i} color="#ffc107" size={16} />
                    ))}
                  </div>
                  <small className="text-muted">
                    {rev.createdAt ? new Date(rev.createdAt).toLocaleString() : ""}
                  </small>
                  <p className="mt-1">{rev.comment}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

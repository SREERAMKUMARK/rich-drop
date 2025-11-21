// FIXED IndroDetailsPage.jsx — full working version with proper makeUrl normalization
import api from "./api";
import makeUrl from "./utils/makeUrl";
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

export default function IndroDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [product, setProduct] = useState(null);
  const [mainImage, setMainImage] = useState("/placeholder.png");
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

  // Fetch product
  const loadProduct = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/api/products/id/${id}`);
      const p = res.data;

      if (p) {
        if (!Array.isArray(p.images) && p.image) p.images = [p.image];
        if (!Array.isArray(p.images)) p.images = [];

        p.images = p.images.map((u) => (u ? makeUrl(u) : "/placeholder.png"));
        p.image = p.image ? makeUrl(p.image) : p.images[0] || "/placeholder.png";

        p.price = typeof p.price !== "undefined" ? p.price : p.mrp ?? 0;
        p.stock = typeof p.stock !== "undefined" ? p.stock : 0;

        setProduct(p);
        setMainImage(p.image || p.images[0] || "/placeholder.png");
      } else {
        setProduct(null);
      }
    } catch (err) {
      console.error("Failed to load product:", err);
      setProduct(null);
    } finally {
      setLoading(false);
    }
  };

  // Fetch reviews
  const fetchReviews = async () => {
    setLoadingReviews(true);
    try {
      const listPromise = api.get(`/api/products/${id}/reviews`).catch(() => ({ data: [] }));
      const sumPromise = api
        .get(`/api/products/${id}/reviews/summary`)
        .catch(() => ({ data: { avgRating: 0, count: 0 } }));

      const [listRes, sumRes] = await Promise.all([listPromise, sumPromise]);

      setReviews(Array.isArray(listRes.data) ? listRes.data : listRes.data || []);
      setSummary(sumRes.data || { avgRating: 0, count: 0 });
    } catch (err) {
      console.warn("Review fetch error", err);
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

  // Submit review
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.username.trim() || !form.comment.trim()) return;

    setBtnState("loading");
    try {
      await api.post(`/api/products/${id}/reviews`, {
        username: form.username.trim(),
        rating: Number(form.rating),
        comment: form.comment.trim(),
      });

      setForm({ username: "", rating: 5, comment: "" });
      await fetchReviews();

      setBtnState("success");
      setTimeout(() => setBtnState("idle"), 1400);
    } catch (err) {
      console.error("Submit review error", err);
      setBtnState("idle");
      alert("Failed to submit review.");
    }
  };

  // Fly-to-cart animation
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

    const dx = cartRect.left + cartRect.width / 2 - (imgRect.left + imgRect.width / 2);
    const dy = cartRect.top + cartRect.height / 2 - (imgRect.top + imgRect.height / 2);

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
        } catch {}
        setAddedToast(true);
        setTimeout(() => setAddedToast(false), 1200);
      },
      { once: true }
    );
  };

  const onAddToCart = async () => {
    if (!product) return;
    try {
      const payload = {
        ...(product || {}),
        id: product._id || product.id,
        quantity: 1,
      };
      await addToCart(payload);
      flyToCart();
    } catch (err) {
      console.warn("addToCart failed", err);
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
        <p className="text-muted">The product you’re looking for doesn’t exist.</p>
        <button className="btn btn-outline-primary mt-2" onClick={() => navigate(-1)}>
          ← Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="container py-5">
      <style>{`
        .cart-fab { position: fixed; top: 18px; right: 18px; width:52px; height:52px; display:flex; align-items:center; justify-content:center; background:#0d6efd; color:#fff; border-radius:50%; box-shadow:0 6px 16px rgba(0,0,0,.15); z-index:1050; cursor:pointer; transition:transform .12s ease; }
        .cart-pulse { animation: pulse 0.5s ease; }
        @keyframes pulse { 0%{transform:scale(1)} 50%{transform:scale(1.12)} 100%{transform:scale(1)} }
        .added-toast { position: fixed; top: 90px; right: 18px; background:#198754; color:#fff; padding:10px 14px; border-radius:999px; box-shadow:0 6px 16px rgba(0,0,0,.15); z-index:1050; font-weight:600; opacity:.95; }
      `}</style>

      <button ref={

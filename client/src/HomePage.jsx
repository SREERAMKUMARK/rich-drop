// client/src/HomePage.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  FaArrowRight,
  FaAward,
  FaBolt,
  FaShieldAlt,
  FaTint,
} from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import api from "./api";
import { useCart } from "./CartContext";
import socket, { ensureConnected } from "./socket";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/** normalize image urls */
function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("/")) return `${API_BASE.replace(/\/$/, "")}${u}`;
  return `${API_BASE.replace(/\/$/, "")}/${u.replace(/^\/+/, "")}`;
}

export default function HomePage() {
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const [products, setProducts] = useState([]); // canonical list from server
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState(null);

  // search input state (desktop) - optional
  const [query, setQuery] = useState("");

  // local fallback filtered list when API search not available
  const [localFiltered, setLocalFiltered] = useState(null);

  // keep track of last search/request to avoid race conditions
  const lastSearchRef = useRef(0);

  // ensure socket connected for realtime
  useEffect(() => {
    try {
      ensureConnected();
    } catch (e) {
      console.warn("ensureConnected failed", e);
    }
  }, []);

  // fetch products (supports optional search param)
  const fetchProducts = async (params = {}) => {
    setLoading(true);
    setServerError(null);
    const requestId = Date.now();
    lastSearchRef.current = requestId;
    try {
      const p = { limit: 36, ...params };
      const res = await api.get("/api/products", { params: p });
      // only use response if it's the latest request
      if (lastSearchRef.current !== requestId) return;
      const data = res?.data;
      const items = Array.isArray(data) ? data : data?.items || [];
      const normalized = items.map((x) => {
        const copy = { ...x };
        if (Array.isArray(copy.images))
          copy.images = copy.images.map(getImageUrl);
        if (copy.image) copy.image = getImageUrl(copy.image);
        return copy;
      });
      setProducts(normalized);
      setLocalFiltered(null); // reset local fallback when we have server results
    } catch (err) {
      console.error("fetchProducts failed", err);
      setServerError(
        "Failed to load products (server search may be unavailable). Using local filter if possible."
      );
      // Fallback: try local filtering of existing products
      if (params.search && params.search.trim()) {
        const q = params.search.trim().toLowerCase();
        setLocalFiltered(
          (products || []).filter((p) => {
            const name = (p.name || p.title || "").toString().toLowerCase();
            const desc = (p.description || "").toString().toLowerCase();
            const cat = (p.category || "").toString().toLowerCase();
            return name.includes(q) || desc.includes(q) || cat.includes(q);
          })
        );
      }
    } finally {
      if (lastSearchRef.current === requestId) setLoading(false);
    }
  };

  // initial load
  useEffect(() => {
    fetchProducts();
    // realtime handlers
    if (!socket) return;

    const onCreated = (product) => {
      try {
        if (!product) return;
        const pid = product._id || product.id;
        if (!pid) return;
        setProducts((prev) => {
          // if exists, update; otherwise prepend
          if (prev.find((p) => String(p._id || p.id) === String(pid))) {
            return prev.map((p) =>
              String(p._id || p.id) === String(pid)
                ? {
                    ...product,
                    image: product.image
                      ? getImageUrl(product.image)
                      : product.image,
                    images: Array.isArray(product.images)
                      ? product.images.map(getImageUrl)
                      : product.images,
                  }
                : p
            );
          }
          const normalized = { ...product };
          if (normalized.image)
            normalized.image = getImageUrl(normalized.image);
          if (Array.isArray(normalized.images))
            normalized.images = normalized.images.map(getImageUrl);
          return [normalized, ...prev].slice(0, 36);
        });
      } catch (e) {
        console.warn("product:created handler error", e);
      }
    };

    const onUpdated = (product) => {
      try {
        if (!product) return;
        const pid = product._id || product.id;
        setProducts((prev) =>
          prev.map((p) =>
            String(p._id || p.id) === String(pid)
              ? {
                  ...product,
                  image: product.image
                    ? getImageUrl(product.image)
                    : product.image,
                  images: Array.isArray(product.images)
                    ? product.images.map(getImageUrl)
                    : product.images,
                }
              : p
          )
        );
      } catch (e) {
        console.warn("product:updated handler error", e);
      }
    };

    const onDeleted = (payload) => {
      try {
        const pid =
          payload && (payload.id || payload._id)
            ? payload.id || payload._id
            : payload;
        setProducts((prev) =>
          prev.filter((p) => String(p._id || p.id) !== String(pid))
        );
      } catch (e) {
        console.warn("product:deleted handler error", e);
      }
    };

    socket.on("product:created", onCreated);
    socket.on("product:updated", onUpdated);
    socket.on("product:deleted", onDeleted);

    return () => {
      try {
        socket.off("product:created", onCreated);
        socket.off("product:updated", onUpdated);
        socket.off("product:deleted", onDeleted);
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // helper to determine logged-in state
  const isAuthenticated = () => {
    const token =
      localStorage.getItem("authToken") || localStorage.getItem("token");
    return !!token;
  };

  // Shop Now always redirects to login (per your earlier request)
  const handleShopNow = () => {
    navigate("/login");
  };

  // SEARCH: submit will call server search and update products on the same page (kept for desktop)
  const handleSearchSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const q = (query || "").trim();
    if (!q) {
      // empty search -> reload default listing
      setLocalFiltered(null);
      await fetchProducts();
      return;
    }
    // call server with search param (change param name if your API expects different key)
    await fetchProducts({ search: q });
  };

  // IMPORTANT: Add to Cart now navigates to login page (unconditional)
  const handleAddToCart = async (product) => {
    // always redirect to login page when clicking Add to Cart on Home
    navigate("/login");
  };

  // decide what to render: use server returned list unless localFiltered exists (fallback)
  const displayedProducts = localFiltered != null ? localFiltered : products;

  // Feature cards data
  const features = [
    {
      icon: FaShieldAlt,
      title: "Certified Quality",
      description: "ISO certified with NSF/ANSI standards compliance",
    },
    {
      icon: FaTint,
      title: "Pure Water",
      description: "Removes 99.9% of impurities including bacteria and viruses",
    },
    {
      icon: FaBolt,
      title: "Energy Efficient",
      description: "Low power consumption with automatic shut-off",
    },
    {
      icon: FaAward,
      title: "5-Year Warranty",
      description: "Comprehensive warranty with free installation",
    },
  ];

  return (
    <>
      <style>{`
        /* Mobile-first styles */
        :root {
          --container-pad: 14px;
          --card-radius: 12px;
        }

        /* reduce container padding */
        .container {
          padding-left: var(--container-pad);
          padding-right: var(--container-pad);
        }

        /* navbar */
        .navbar {
          padding-top: 10px;
          padding-bottom: 10px;
        }
        .navbar-brand { font-size: 1.2rem; }
        .nav-compact-btn {
          padding: 6px 12px;
          font-size: 0.9rem;
        }

        /* hero */
        .hero {
          height: 48vh;
          min-height: 260px;
        }
        .hero .display-4 {
          font-size: 1.6rem;
          line-height: 1.05;
        }
        .hero .lead { font-size: 0.95rem; }

        /* feature card (stack on mobile) */
        .feature-card {
          border-radius: var(--card-radius);
          background: white;
          box-shadow: 0 6px 20px rgba(21,36,84,0.05);
          padding: 18px;
          min-height: 140px;
          text-align: center;
        }
        .feature-icon {
          width: 56px;
          height: 56px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 10px;
          background: #1471ff;
          color: white;
          margin-bottom: 8px;
          font-size: 1.1rem;
        }

        /* product image & card */
        .product-image {
          object-fit: cover;
          height: 160px;
          width: 100%;
          border-top-left-radius: var(--card-radius);
          border-top-right-radius: var(--card-radius);
        }
        .card {
          border-radius: var(--card-radius);
        }
        .card .card-body { padding: 14px; }

        /* product buttons full width on mobile */
        .product-btn {
          width: 100%;
          padding: 10px 14px;
          font-size: 0.95rem;
        }

        /* smaller text */
        h6 { font-size: 0.98rem; }

        /* layout spacing */
        .section-compact { padding-top: 28px; padding-bottom: 28px; }

        /* Hide desktop search on very small screens */
        @media (max-width: 767.98px) {
          .search-form-desktop { display: none !important; }
          .hero { height: 52vh; min-height: 280px; }
          .feature-card { text-align: left; display: flex; gap: 12px; align-items: center; }
          .feature-icon { margin-bottom: 0; }
          .feature-card h5 { margin: 0; font-size: 1rem; }
          .feature-card p { margin: 0; font-size: 0.85rem; color: #6b7280; }
          /* product card stacking: single column */
          .col-12.col-md-6.col-lg-4 { flex: 0 0 100%; max-width: 100%; }
          .product-image { height: 140px; }
          .hero .display-4 { font-size: 1.4rem; }
          .product-btn { width: 100%; }
        }

        /* tablet+ */
        @media (min-width: 768px) {
          .feature-card { text-align: center; display: block; padding: 22px; }
          .product-image { height: 200px; }
        }

        /* desktop: keep default visuals */
        @media (min-width: 992px) {
          .hero { height: 60vh; min-height: 360px; }
          .hero .display-4 { font-size: 2.5rem; }
          .col-12.col-md-6.col-lg-4 { flex: 0 0 33.3333%; max-width: 33.3333%; }
          .product-image { height: 220px; }
        }
      `}</style>

      <div
        className="min-vh-100"
        style={{ background: "#f8fcff", color: "#222" }}
      >
        {/* Navbar */}
        <nav className="navbar navbar-expand-lg navbar-light bg-white shadow-sm sticky-top">
          <div className="container d-flex align-items-center justify-content-between">
            <Link
              className="navbar-brand fw-bold text-primary"
              to="/"
              style={{ display: "flex", alignItems: "center", gap: 8 }}
            >
              <span style={{ fontSize: 20 }}>💧</span>
              <span style={{ letterSpacing: 0.2 }}>Rich Drop</span>
            </Link>

            {/* desktop search (kept for larger screens) */}
            <form
              className="d-flex mx-auto w-50 search-form-desktop"
              onSubmit={handleSearchSubmit}
              role="search"
              aria-label="Site search"
              style={{ maxWidth: 640 }}
            >
              <input
                className="form-control rounded-pill px-3"
                type="search"
                placeholder="Search premium water products..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search products"
              />
              <button
                className="btn btn-primary ms-2 rounded-pill px-4"
                type="submit"
                aria-label="Search"
              >
                Search
              </button>
            </form>

            <div className="d-flex align-items-center" style={{ gap: 8 }}>
              <Link
                to="/login"
                className="btn btn-outline-primary nav-compact-btn rounded-pill"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="btn btn-primary nav-compact-btn rounded-pill"
              >
                Signup
              </Link>
            </div>
          </div>
        </nav>

        {/* Hero */}
        <div
          className="hero d-flex align-items-center justify-content-center text-center"
          style={{
            background:
              "linear-gradient(rgba(4,20,40,0.55), rgba(4,20,40,0.55)), url('https://images.unsplash.com/photo-1507525428034-b723cf961d3e') center/cover no-repeat",
            color: "white",
            textShadow: "2px 2px 8px rgba(0,0,0,0.6)",
          }}
        >
          <div style={{ width: "100%", padding: "18px", maxWidth: 980 }}>
            <motion.h1
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.9 }}
              className="fw-bold display-4"
            >
              Premium Hydration, Redefined.
            </motion.h1>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="lead mt-2"
            >
              Curated purifiers, parts and accessories — real-time offers &
              stock.
            </motion.p>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 }}
              style={{ marginTop: 18 }}
            >
              <button
                type="button"
                className="btn btn-outline-light rounded-pill"
                style={{ padding: "10px 20px", width: "auto", minWidth: 160 }}
                onClick={handleShopNow}
              >
                Shop Now
              </button>
            </motion.div>
          </div>
        </div>

        {/* Features */}
        <section className="container section-compact">
          <div className="text-center mb-4">
            <h2 className="fw-bold mb-2 text-primary">Why Choose Rich Drop?</h2>
            <p className="text-muted small">
              Advanced technology meets superior quality for the healthiest
              water purification
            </p>
          </div>

          <div className="row g-3">
            {features.map((f, i) => {
              const Icon = f.icon;
              return (
                <div key={i} className="col-12 col-md-6 col-lg-3">
                  <div className="feature-card">
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 12 }}
                    >
                      <div className="feature-icon">
                        <Icon />
                      </div>
                      <div>
                        <h5 className="fw-semibold mb-1">{f.title}</h5>
                        <p className="text-muted small mb-0">{f.description}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Featured / Products */}
        <section className="container section-compact">
          <div className="mb-3 text-center text-md-start">
            <h2 className="fw-bold mb-1">Featured Products</h2>
            <p className="text-muted small">
              Live product list (updates in real time)
            </p>
          </div>

          {serverError && (
            <div className="alert alert-warning">{serverError}</div>
          )}

          <div className="row g-3">
            {loading ? (
              <div className="col-12 text-center py-5 text-muted">
                Loading products...
              </div>
            ) : displayedProducts && displayedProducts.length ? (
              displayedProducts.slice(0, 36).map((p) => (
                <div key={p._id || p.id} className="col-12 col-md-6 col-lg-4">
                  <div
                    className="card border-0 shadow-sm h-100"
                    style={{ borderRadius: "12px", overflow: "hidden" }}
                  >
                    <img
                      src={
                        p.image ||
                        (p.images && p.images[0]) ||
                        "/placeholder.png"
                      }
                      alt={p.name}
                      className="product-image"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = "/placeholder.png";
                      }}
                    />
                    <div className="card-body d-flex flex-column">
                      <div style={{ minHeight: 54 }}>
                        <h6 className="fw-bold text-dark">{p.name}</h6>
                        <div className="small text-muted">
                          {p.category || ""}
                        </div>
                      </div>

                      <div className="mt-auto" style={{ marginTop: 12 }}>
                        <div className="text-primary fs-5 fw-bold">
                          ₹ {p.price || p.mrp || 0}
                        </div>
                        <div style={{ marginTop: 10 }}>
                          <button
                            className="btn btn-primary product-btn"
                            onClick={() => handleAddToCart(p)}
                          >
                            Add to Cart
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-12 text-center py-5 text-muted">
                No products found.
              </div>
            )}
          </div>
        </section>

        {/* CTA */}
        <section
          className="py-4"
          style={{ background: "linear-gradient(180deg,#e6f7ff,transparent)" }}
        >
          <div className="container text-center py-4">
            <h3 className="fw-bold mb-2">Build Your Custom RO System</h3>
            <p className="text-muted mb-3">
              Design the perfect water purification system tailored to your
              needs.
            </p>
            <button
              className="btn btn-primary rounded-pill"
              style={{ padding: "10px 18px" }}
              onClick={() => {
                if (!isAuthenticated()) navigate("/login");
                else navigate("/builder");
              }}
            >
              Start Building Now <FaArrowRight className="ms-2" />
            </button>
          </div>
        </section>

        {/* Footer */}
        <footer
          className="text-center py-4"
          style={{ background: "#0a1a2f", color: "#fff" }}
        >
          <div className="container">
            <h4 className="fw-bold">💧 Rich Drop</h4>
            <p className="small text-light">
              Premium Hydration for Modern Life
            </p>
            <div className="d-flex justify-content-center gap-3 mb-3">
              <Link to="/about" className="text-info">
                About Us
              </Link>
              <Link to="/contact" className="text-info">
                Contact
              </Link>
              <Link to="/privacy" className="text-info">
                Privacy Policy
              </Link>
            </div>
            <hr className="border-light" />
            <small className="text-light">
              © {new Date().getFullYear()} Rich Drop. All Rights Reserved.
            </small>
          </div>
        </footer>
      </div>
    </>
  );
}

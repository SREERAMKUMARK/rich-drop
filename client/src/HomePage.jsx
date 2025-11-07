// client/src/HomePage.jsx
import axios from "axios";
import "bootstrap/dist/css/bootstrap.min.css";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import {
  FaArrowRight,
  FaAward,
  FaBolt,
  FaShieldAlt,
  FaTint,
} from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:3001";

/**
 * makeUrl - turn a stored path like "/uploads/products/abc.jpg"
 * into an absolute URL pointed at the API server.
 */
function makeUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;
  if (!u.startsWith("/")) u = `/${u}`;
  return `${API_BASE}${u}`;
}

/**
 * A small ProductCard local component so you don't need to add a new file.
 * Accepts { _id, name, price, image, images, featured } (matches your API shape)
 */
function ProductCard({ product }) {
  const navigate = useNavigate();
  const img =
    (product.images && product.images[0]) ||
    product.image ||
    "/placeholder.png";
  return (
    <div className="card border-0 shadow h-100 rounded-4">
      <img
        src={makeUrl(img)}
        className="card-img-top rounded-top-4"
        alt={product.name}
        style={{ objectFit: "cover", height: 220 }}
        onError={(e) => {
          e.target.onerror = null;
          e.target.src = "/placeholder.png";
        }}
      />
      <div className="card-body text-center">
        <h6 className="fw-bold text-dark" style={{ minHeight: 48 }}>
          {product.name}
        </h6>
        <p className="text-primary fs-5 fw-bold">₹ {product.price}</p>
        <div className="d-flex justify-content-center gap-2">
          {/* Button click should go to login */}
          <button
            type="button"
            className="btn btn-outline-primary btn-sm rounded-pill px-3"
            onClick={() => navigate("/login")}
          >
            View
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm rounded-pill px-3"
            onClick={() => navigate("/login")}
          >
            Add to Cart
          </button>
        </div>
      </div>
    </div>
  );
}

const fallbackProducts = [
  {
    _id: "p1",
    name: "AquaPure Premium 7-Stage RO",
    price: 12999,
    images: [
      "https://tse1.mm.bing.net/th/id/OIP.H-5zEYuUmrgSRKTUMFjMjgAAAA?pid=Api&P=0&h=180",
    ],
    featured: true,
  },
  {
    _id: "p2",
    name: "AquaPure Ultra 9-Stage",
    price: 16999,
    images: [
      "https://tse3.mm.bing.net/th/id/OIP.YQW-8ifU0kjDcdDbXd_nJAAAAA?pid=Api&P=0&h=180",
    ],
    featured: true,
  },
  {
    _id: "p3",
    name: "AquaPure Essential 5-Stage",
    price: 8999,
    images: [
      "https://tse3.mm.bing.net/th/id/OIP.LjIC-s7vhHKGWnOMqKJ9ZwHaHa?pid=Api&P=0&h=180",
    ],
  },
];

export default function HomePage() {
  const navigate = useNavigate();
  const [featured, setFeatured] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Try to fetch featured products from your API; fallback to static list
    let mounted = true;
    (async () => {
      try {
        // many backends support query like ?limit=3 - adapt if your API differs
        const res = await axios.get(`${API_BASE}/api/products?limit=6`);
        if (mounted && res && Array.isArray(res.data) && res.data.length) {
          setFeatured(res.data.slice(0, 6));
        } else if (mounted) {
          setFeatured(fallbackProducts);
        }
      } catch (err) {
        // fallback if API unavailable
        console.warn(
          "Failed to load featured products, using fallback",
          err && err.message
        );
        if (mounted) setFeatured(fallbackProducts);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => (mounted = false);
  }, []);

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

  // Intercept search form submit to redirect to login (per request)
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    navigate("/login");
  };

  return (
    <div
      className="min-vh-100"
      style={{ background: "#f8fcff", color: "#222" }}
    >
      {/* Navbar */}
      <nav className="navbar navbar-expand-lg navbar-light bg-white shadow-sm sticky-top py-3">
        <div className="container">
          <Link className="navbar-brand fw-bold fs-3 text-primary" to="/">
            💧 Rich Drop
          </Link>

          <form className="d-flex mx-auto w-50" onSubmit={handleSearchSubmit}>
            <input
              className="form-control rounded-pill px-3"
              type="search"
              placeholder="Search premium water products..."
            />
            <button
              className="btn btn-primary ms-2 rounded-pill px-4"
              type="submit"
            >
              Search
            </button>
          </form>

          <div>
            {/* Login/Signup kept as links — you can keep them or force-login as well */}
            <Link
              to="/login"
              className="btn btn-outline-primary me-2 rounded-pill px-3"
            >
              Login
            </Link>
            <Link to="/register" className="btn btn-primary rounded-pill px-3">
              Signup
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <div
        className="text-center d-flex align-items-center justify-content-center"
        style={{
          height: "70vh",
          background:
            "linear-gradient(rgba(4,20,40,0.55), rgba(4,20,40,0.55)), url('https://images.unsplash.com/photo-1507525428034-b723cf961d3e') center/cover no-repeat",
          color: "white",
          textShadow: "2px 2px 8px rgba(0,0,0,0.7)",
        }}
      >
        <div className="p-4 rounded-4">
          <motion.h1
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9 }}
            className="fw-bold display-4"
          >
            Premium Hydration, Redefined.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4, duration: 0.9 }}
            className="lead mt-3"
          >
            Explore RO Spares, smart purifiers, and elite accessories crafted
            for your lifestyle.
          </motion.p>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.9 }}
          >
            {/* Shop Now should go to login */}
            <button
              type="button"
              className="btn btn-outline-light btn-lg rounded-pill px-4 mt-3"
              onClick={() => navigate("/login")}
            >
              Shop Now
            </button>
          </motion.div>
        </div>
      </div>

      {/* Features */}
      <section className="container my-5">
        <div className="text-center mb-4">
          <h2 className="fw-bold mb-2 text-primary">Why Choose Rich Drop?</h2>
          <p className="text-muted lead">
            Advanced technology meets superior quality for the healthiest water
            purification
          </p>
        </div>

        <div className="row g-4">
          {features.map((f, i) => {
            const Icon = f.icon;
            return (
              <motion.div
                key={i}
                className="col-12 col-md-6 col-lg-3"
                whileHover={{ y: -6, scale: 1.03 }}
              >
                <div className="card border-0 shadow-card h-100 rounded-4">
                  <div className="card-body text-center p-4">
                    <div
                      className="bg-primary text-white rounded-3 d-inline-flex align-items-center justify-content-center mb-3"
                      style={{ width: 56, height: 56 }}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <h5 className="fw-semibold">{f.title}</h5>
                    <p className="text-muted small">{f.description}</p>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Featured Products */}
      <section className="container my-5">
        <div className="d-flex align-items-center justify-content-between mb-4">
          <div>
            <h2 className="fw-bold mb-1">Featured Products</h2>
            <p className="text-muted small">
              Our most popular water purification systems
            </p>
          </div>
          {/* View All button should navigate to login */}
          <button
            type="button"
            className="btn btn-outline-primary d-none d-md-inline-flex align-items-center"
            onClick={() => navigate("/login")}
          >
            View All <FaArrowRight className="ms-2" />
          </button>
        </div>

        <div className="row g-4">
          {(loading ? fallbackProducts : featured).slice(0, 6).map((p) => (
            <div key={p._id || p.id} className="col-12 col-md-6 col-lg-4">
              <ProductCard product={p} />
            </div>
          ))}
        </div>

        <div className="text-center mt-4 d-md-none">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={() => navigate("/login")}
          >
            View All Products <FaArrowRight className="ms-2" />
          </button>
        </div>
      </section>

      {/* Build CTA */}
      <section
        className="py-5"
        style={{ background: "linear-gradient(180deg,#e6f7ff,transparent)" }}
      >
        <div className="container text-center py-5">
          <h3 className="fw-bold mb-3">Build Your Custom RO System</h3>
          <p className="text-muted mb-4">
            Design the perfect water purification system tailored to your needs.
          </p>
          <button
            className="btn btn-primary rounded-pill px-4"
            onClick={() => navigate("/login")}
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
          <p className="small text-light">Premium Hydration for Modern Life</p>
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
  );
}

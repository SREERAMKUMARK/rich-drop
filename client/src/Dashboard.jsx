// client/src/DashboardPage.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import {
  FaBars,
  FaBox,
  FaCube,
  FaFilter,
  FaHome,
  FaList,
  FaShoppingCart,
  FaTimes,
  FaUserCircle,
  FaUserFriends,
  FaWhatsapp,
} from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import api from "./api";
import { useCart } from "./CartContext";
import socket, { ensureConnected } from "./socket";

/**
 * DashboardPage (improved design)
 * - unchanged features; only fixes image URL resolution for deployed backend
 */

// Prefer VITE_API_URL (set in Vercel) then legacy VITE_API_BASE, then window origin
const API_BASE =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE ||
  (typeof window !== "undefined" ? window.location.origin : "http://localhost:3001");

// Optional explicit uploads base (recommended)
const UPLOADS_BASE =
  import.meta.env.VITE_UPLOADS_BASE ||
  (API_BASE ? `${API_BASE.replace(/\/$/, "")}/uploads` : "/uploads");

// Utility: normalize image URLs coming from server (handles absolute URLs and server-relative paths)
function getImageUrl(u) {
  if (!u) return "/placeholder.png";
  if (/^https?:\/\//i.test(u)) return u;

  // strip leading slashes
  const cleaned = String(u).replace(/^\/+/, "");

  // if it's an uploads path, use UPLOADS_BASE
  if (cleaned.startsWith("uploads/")) {
    return `${UPLOADS_BASE.replace(/\/$/, "")}/${cleaned.replace(/^uploads\//, "")}`;
  }

  // otherwise, prefix with API_BASE
  return `${API_BASE.replace(/\/$/, "")}/${cleaned}`;
}

// small debounce util
function debounce(fn, wait = 300) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

export default function DashboardPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const navigate = useNavigate();
  const { addToCart } = useCart();

  // products, loading, search
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [query, setQuery] = useState("");
  const [serverError, setServerError] = useState(null);

  // applied filters
  const [appliedCategory, setAppliedCategory] = useState("");
  const [appliedBrand, setAppliedBrand] = useState("");
  const [appliedPriceMin, setAppliedPriceMin] = useState("");
  const [appliedPriceMax, setAppliedPriceMax] = useState("");
  const [appliedMinRating, setAppliedMinRating] = useState("");
  const [appliedInStockOnly, setAppliedInStockOnly] = useState(false);
  const [appliedSort, setAppliedSort] = useState("relevance");

  // modal temp fields
  const [tempCategory, setTempCategory] = useState("");
  const [tempBrand, setTempBrand] = useState("");
  const [tempPriceMin, setTempPriceMin] = useState("");
  const [tempPriceMax, setTempPriceMax] = useState("");
  const [tempMinRating, setTempMinRating] = useState("");
  const [tempInStockOnly, setTempInStockOnly] = useState(false);
  const [tempSort, setTempSort] = useState("relevance");

  // pagination
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 24;
  const [totalResults, setTotalResults] = useState(0);

  // facets (derived from fetched page)
  const [availableCategories, setAvailableCategories] = useState([]);
  const [availableBrands, setAvailableBrands] = useState([]);

  // ensure socket connection
  useEffect(() => {
    try {
      ensureConnected();
    } catch (e) {
      console.warn("ensureConnected failed", e);
    }
  }, []);

  // Build request params from applied filters + page
  const buildParams = (overrides = {}) => {
    const params = {};
    if (query && query.trim()) params.search = query.trim();
    if (appliedCategory) params.category = appliedCategory;
    if (appliedBrand) params.brand = appliedBrand;
    if (appliedPriceMin !== "") params.price_min = Number(appliedPriceMin);
    if (appliedPriceMax !== "") params.price_max = Number(appliedPriceMax);
    if (appliedMinRating) params.min_rating = Number(appliedMinRating);
    if (appliedInStockOnly) params.inStock = "true";
    if (appliedSort) params.sort = appliedSort;
    params.page = overrides.page || page;
    params.limit = overrides.limit || PAGE_SIZE;
    return params;
  };

  // Fetch products
  const fetchProducts = async (opts = {}) => {
    setLoadingProducts(true);
    setServerError(null);
    try {
      const params = opts.params || buildParams();
      const res = await api.get("/api/products", { params });
      const data = res?.data;
      // support either array or { items, meta }
      const items = Array.isArray(data) ? data : data?.items || [];
      const meta = Array.isArray(data)
        ? { total: items.length }
        : data?.meta || { total: items.length };
      // normalize images to absolute urls if product contains relative paths
      const normalized = items.map((p) => {
        const copy = { ...p };
        if (Array.isArray(copy.images)) {
          copy.images = copy.images.map((u) => getImageUrl(u));
        }
        if (copy.image) copy.image = getImageUrl(copy.image);
        return copy;
      });
      setProducts(normalized);
      setTotalResults(meta.total || normalized.length);

      // set facets (if not available yet)
      if (!availableCategories.length && normalized.length) {
        setAvailableCategories(
          Array.from(
            new Set(normalized.map((x) => x.category).filter(Boolean))
          ).slice(0, 40)
        );
      }
      if (!availableBrands.length && normalized.length) {
        setAvailableBrands(
          Array.from(new Set(normalized.map((x) => x.brand).filter(Boolean)))
        );
      }
    } catch (err) {
      console.error("fetchProducts failed", err);
      setServerError("Failed to load products");
    } finally {
      setLoadingProducts(false);
    }
  };

  // debounced search
  const debouncedSearch = useMemo(
    () =>
      debounce((q) => {
        setPage(1);
        fetchProducts({ params: { ...buildParams(), page: 1 } });
      }, 350),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      appliedCategory,
      appliedBrand,
      appliedPriceMin,
      appliedPriceMax,
      appliedMinRating,
      appliedInStockOnly,
      appliedSort,
      query,
    ]
  );

  // initial load + socket subscriptions
  useEffect(() => {
    fetchProducts({ params: buildParams() });

    if (!socket) return;

    const onCreated = (product) => {
      try {
        if (!product) return;
        const pid = product._id || product.id;
        if (!pid) return;
        setProducts((prev) => {
          if (prev.find((p) => String(p._id || p.id) === String(pid))) {
            return prev.map((p) =>
              String(p._id || p.id) === String(pid)
                ? {
                    ...product,
                    image: product.image ? getImageUrl(product.image) : product.image,
                    images: Array.isArray(product.images) ? product.images.map(getImageUrl) : product.images,
                  }
                : p
            );
          }
          const passesCategory =
            !appliedCategory ||
            String(product.category || "") === String(appliedCategory);
          const passesBrand =
            !appliedBrand ||
            String(product.brand || "") === String(appliedBrand);
          const priceVal = Number(product.price || product.mrp || 0);
          const priceOk =
            (appliedPriceMin === "" || priceVal >= Number(appliedPriceMin)) &&
            (appliedPriceMax === "" || priceVal <= Number(appliedPriceMax));
          const ratingOk =
            !appliedMinRating ||
            Number(product.rating || 0) >= Number(appliedMinRating);
          const stockOk = !appliedInStockOnly || Number(product.stock || 0) > 0;
          if (passesCategory && passesBrand && priceOk && ratingOk && stockOk) {
            const normalized = { ...product };
            if (normalized.image) normalized.image = getImageUrl(normalized.image);
            if (Array.isArray(normalized.images)) normalized.images = normalized.images.map(getImageUrl);
            return [normalized, ...prev];
          }
          return prev;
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
            String(p._1 || p.id) === String(pid)
              ? {
                  ...product,
                  image: product.image ? getImageUrl(product.image) : product.image,
                  images: Array.isArray(product.images) ? product.images.map(getImageUrl) : product.images,
                }
              : p
          )
        );
      } catch (e) {
        // fallback safer map if above has mismatch
        try {
          setProducts((prev) =>
            prev.map((p) => {
              const idA = String(p._id || p.id);
              const idB = String(product._id || product.id);
              if (idA === idB) {
                const normalized = {
                  ...product,
                  image: product.image ? getImageUrl(product.image) : product.image,
                  images: Array.isArray(product.images) ? product.images.map(getImageUrl) : product.images,
                };
                return normalized;
              }
              return p;
            })
          );
        } catch (err) {
          console.warn("product:updated fallback error", err);
        }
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
  }, [
    appliedCategory,
    appliedBrand,
    appliedPriceMin,
    appliedPriceMax,
    appliedMinRating,
    appliedInStockOnly,
    appliedSort,
    query,
    page,
  ]);

  // Auth helpers
  const isAuthenticated = () => {
    const token =
      localStorage.getItem("authToken") || localStorage.getItem("token");
    return !!token;
  };

  const requireLoginNavigate = (dest) => {
    if (!isAuthenticated()) {
      navigate("/login");
      return false;
    }
    navigate(dest);
    return true;
  };

  // handlers
  const handleAddToCart = async (product) => {
    try {
      if (!isAuthenticated()) {
        navigate("/login");
        return;
      }
      await addToCart(product);
      navigate("/cart");
    } catch (e) {
      console.warn("addToCart failed", e);
    }
  };

  const goToBuilder = () => {
    if (!isAuthenticated()) {
      navigate("/login");
      return;
    }
    navigate("/builder");
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem("authToken");
      localStorage.removeItem("token");
      sessionStorage.clear();
      api.post("/api/auth/logout").catch(() => {});
    } catch (e) {
      console.warn("logout error", e);
    }
    navigate("/login");
  };

  const onSearchChange = (e) => {
    const v = e.target.value;
    setQuery(v);
    debouncedSearch(v);
  };

  const openFilterModal = () => {
    setTempCategory(appliedCategory);
    setTempBrand(appliedBrand);
    setTempPriceMin(appliedPriceMin);
    setTempPriceMax(appliedPriceMax);
    setTempMinRating(appliedMinRating);
    setTempInStockOnly(appliedInStockOnly);
    setTempSort(appliedSort);
    setFilterOpen(true);
  };

  const applyFiltersFromModal = () => {
    setAppliedCategory(tempCategory);
    setAppliedBrand(tempBrand);
    setAppliedPriceMin(tempPriceMin);
    setAppliedPriceMax(tempPriceMax);
    setAppliedMinRating(tempMinRating);
    setAppliedInStockOnly(tempInStockOnly);
    setAppliedSort(tempSort);
    setFilterOpen(false);
    setPage(1);
    fetchProducts({ params: { ...buildParams(), page: 1 } });
  };

  const cancelModal = () => setFilterOpen(false);

  // visibleProducts is products after client instantaneous search (we still call server for authoritative results)
  const visibleProducts = useMemo(() => {
    if (!query || query.trim().length < 1) return products;
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const name = (p.name || p.title || "").toString().toLowerCase();
      const desc = (p.description || "").toString().toLowerCase();
      const cat = (p.category || "").toString().toLowerCase();
      return name.includes(q) || desc.includes(q) || cat.includes(q);
    });
  }, [products, query]);

  // pagination helpers
  const totalPages = Math.max(
    1,
    Math.ceil((totalResults || visibleProducts.length) / PAGE_SIZE)
  );
  const goToPage = (n) => {
    const next = Math.max(1, Math.min(totalPages, n));
    setPage(next);
    fetchProducts({ params: { ...buildParams(), page: next } });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // small responsive styles (kept inline for single-file)
  const sidebarWidth = 320;
  const heroHeight = "46vh";
  const cardImageHeight = 260;

  return (
    <div style={{ background: "#f4f8fb", color: "#222", minHeight: "100vh" }}>
      {/* Navbar */}
      <nav className="navbar navbar-expand-lg navbar-light bg-white shadow-sm sticky-top py-3">
        <div className="container-fluid">
          <button
            className="btn btn-outline-primary me-3"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            style={{
              width: 44,
              height: 44,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
            }}
          >
            <FaBars size={18} />
          </button>

          <Link className="navbar-brand fw-bold fs-4 text-primary" to="/">
            💧 Rich Drop
          </Link>

          <form
            className="d-flex mx-auto w-50"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              fetchProducts({ params: { ...buildParams(), page: 1 } });
            }}
            style={{ gap: 8 }}
          >
            <input
              className="form-control rounded-pill px-3 shadow-sm"
              type="search"
              value={query}
              onChange={onSearchChange}
              placeholder="Search for water purifiers, parts, bottles..."
              aria-label="Search products"
              style={{ height: 44 }}
            />

            <button
              className="btn btn-primary ms-2 rounded-pill px-4"
              type="submit"
              style={{ height: 44 }}
            >
              Search
            </button>

            <button
              type="button"
              className="btn btn-outline-secondary ms-2 rounded-pill"
              onClick={openFilterModal}
              title="Filters"
              style={{
                height: 44,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <FaFilter /> Filters
            </button>

            <button
              type="button"
              className="btn btn-success ms-2 rounded-pill d-none d-md-inline-flex align-items-center"
              onClick={goToBuilder}
              title="Build your RO"
              style={{ whiteSpace: "nowrap", height: 44 }}
            >
              <FaCube className="me-2" /> Build your RO
            </button>
          </form>

          <div className="d-flex align-items-center" style={{ gap: 8 }}>
            <div className="dropdown me-2">
              <button
                className="btn btn-outline-secondary dropdown-toggle rounded-pill"
                type="button"
                id="pagesDropdown"
                data-bs-toggle="dropdown"
                aria-expanded="false"
              >
                Pages
              </button>
              <ul
                className="dropdown-menu dropdown-menu-end"
                aria-labelledby="pagesDropdown"
              >
                <li>
                  <Link
                    className="dropdown-item"
                    to="/water-dispenser"
                    onClick={() => setMenuOpen(false)}
                  >
                    Water Dispensers
                  </Link>
                </li>
                <li>
                  <Link
                    className="dropdown-item"
                    to="/domestic-ro"
                    onClick={() => setMenuOpen(false)}
                  >
                    Domestic RO
                  </Link>
                </li>
                <li>
                  <Link
                    className="dropdown-item"
                    to="/offers"
                    onClick={() => setMenuOpen(false)}
                  >
                    Offers
                  </Link>
                </li>
                <li>
                  <Link
                    className="dropdown-item"
                    to="/my-orders"
                    onClick={() => {
                      setMenuOpen(false);
                      if (!isAuthenticated()) navigate("/login");
                    }}
                  >
                    My Orders
                  </Link>
                </li>
                <li>
                  <Link
                    className="dropdown-item"
                    to="/wishlist"
                    onClick={() => {
                      setMenuOpen(false);
                      if (!isAuthenticated()) navigate("/login");
                    }}
                  >
                    Wishlist
                  </Link>
                </li>
                <li>
                  <hr className="dropdown-divider" />
                </li>
                <li>
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setMenuOpen(false);
                      if (!isAuthenticated()) navigate("/login");
                      else goToBuilder();
                    }}
                  >
                    Build your RO
                  </button>
                </li>
              </ul>
            </div>

            <button
              className="btn btn-outline-primary me-2 rounded-pill"
              onClick={() => {
                if (!isAuthenticated()) navigate("/login");
                else navigate("/cart");
              }}
              style={{ height: 44 }}
            >
              <FaShoppingCart className="me-1" /> Cart
            </button>
            <button
              className="btn btn-outline-secondary rounded-pill"
              onClick={() => {
                if (!isAuthenticated()) navigate("/login");
                else navigate("/AccountPage");
              }}
              style={{ height: 44 }}
            >
              <FaUserCircle className="me-1" /> Account
            </button>
          </div>
        </div>
      </nav>

      {/* Sidebar Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ x: -400 }}
              animate={{ x: 0 }}
              exit={{ x: -400 }}
              transition={{ type: "tween", duration: 0.22 }}
              className="position-fixed top-0 start-0 h-100 bg-white shadow"
              style={{
                width: sidebarWidth,
                zIndex: 1050,
                display: "flex",
                flexDirection: "column",
                borderTopRightRadius: 8,
                borderBottomRightRadius: 8,
                overflow: "hidden",
              }}
            >
              <div className="d-flex justify-content-between align-items-center p-3 border-bottom">
                <h5 className="fw-bold text-primary mb-0">Menu</h5>
                <button
                  className="btn btn-sm btn-outline-danger"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                >
                  <FaTimes />
                </button>
              </div>

              <div
                style={{ flex: 1, overflowY: "auto", padding: "1rem 0.75rem" }}
              >
                <ul className="list-unstyled mb-0" style={{ lineHeight: 1.8 }}>
                  <li className="mb-3 px-3">
                    <div
                      className="fw-semibold d-flex align-items-center"
                      style={{ gap: 10 }}
                    >
                      <FaHome /> <span style={{ fontSize: 16 }}>Welcome</span>
                    </div>
                  </li>

                  <li className="px-3 mb-2">
                    <Link
                      to="/domestic-ro"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaBox className="me-3 text-primary" /> Domestic RO System
                    </Link>
                  </li>
                  <li className="px-3 mb-2">
                    <Link
                      to="/domestic-spares"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaBox className="me-3 text-primary" /> Domestic Spares
                    </Link>
                  </li>
                  <li className="px-3 mb-2">
                    <Link
                      to="/industrial-ro"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaBox className="me-3 text-primary" /> Industrial RO
                      System
                    </Link>
                  </li>
                  <li className="px-3 mb-2">
                    <Link
                      to="/industrial-spares"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaBox className="me-3 text-primary" /> Industrial Spares
                    </Link>
                  </li>
                  <li className="px-3 mb-2">
                    <Link
                      to="/water-dispenser"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaBox className="me-3 text-primary" /> Water Dispenser
                    </Link>
                  </li>

                  <hr />

                  <li className="px-3 mb-2">
                    <Link
                      to="/my-orders"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => {
                        setMenuOpen(false);
                        if (!isAuthenticated()) navigate("/login");
                      }}
                    >
                      <FaList className="me-3 text-primary" /> My Orders
                    </Link>
                  </li>

                  <li className="px-3 mb-2">
                    <Link
                      to="/service-requests"
                      className="text-decoration-none text-dark d-flex align-items-center"
                      onClick={() => setMenuOpen(false)}
                    >
                      <FaUserFriends className="me-3 text-primary" /> Service
                      Request
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="border-top p-3">
                <div className="small text-muted">Need help?</div>
                <div className="d-flex gap-2 mt-2">
                  <a
                    href="https://wa.me/9843515552"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-success btn-sm w-100"
                  >
                    <FaWhatsapp className="me-2" /> Chat on WhatsApp
                  </a>
                </div>
              </div>
            </motion.div>

            {/* overlay */}
            <motion.div
              className="position-fixed top-0 start-0 w-100 h-100"
              style={{ background: "rgba(0,0,0,0.45)", zIndex: 1040 }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMenuOpen(false)}
            />
          </>
        )}
      </AnimatePresence>

      {/* Filter modal */}
      {filterOpen && (
        <div
          className="modal fade show d-block"
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          style={{ background: "rgba(0,0,0,0.4)", zIndex: 2000 }}
        >
          <div
            className="modal-dialog modal-dialog-centered modal-lg"
            role="document"
          >
            <div className="modal-content rounded-3">
              <div className="modal-header">
                <h5 className="modal-title">Filters</h5>
                <button
                  type="button"
                  className="btn-close"
                  aria-label="Close"
                  onClick={cancelModal}
                />
              </div>
              <div className="modal-body">
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label">Category</label>
                    <select
                      className="form-select"
                      value={tempCategory}
                      onChange={(e) => setTempCategory(e.target.value)}
                    >
                      <option value="">All categories</option>
                      {availableCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label">Brand</label>
                    <select
                      className="form-select"
                      value={tempBrand}
                      onChange={(e) => setTempBrand(e.target.value)}
                    >
                      <option value="">All brands</option>
                      {availableBrands.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label">Price Min</label>
                    <input
                      type="number"
                      className="form-control"
                      value={tempPriceMin}
                      onChange={(e) => setTempPriceMin(e.target.value)}
                      placeholder="Min"
                      min="0"
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label">Price Max</label>
                    <input
                      type="number"
                      className="form-control"
                      value={tempPriceMax}
                      onChange={(e) => setTempPriceMax(e.target.value)}
                      placeholder="Max"
                      min="0"
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label">Minimum Rating</label>
                    <select
                      className="form-select"
                      value={tempMinRating}
                      onChange={(e) => setTempMinRating(e.target.value)}
                    >
                      <option value="">Any</option>
                      <option value="4">4 & up</option>
                      <option value="3">3 & up</option>
                      <option value="2">2 & up</option>
                      <option value="1">1 & up</option>
                    </select>
                  </div>

                  <div className="col-md-6 d-flex align-items-center">
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="tempInStock"
                        checked={tempInStockOnly}
                        onChange={(e) => setTempInStockOnly(e.target.checked)}
                      />
                      <label className="form-check-label" htmlFor="tempInStock">
                        In stock only
                      </label>
                    </div>
                  </div>

                  <div className="col-12">
                    <label className="form-label">Sort by</label>
                    <select
                      className="form-select"
                      value={tempSort}
                      onChange={(e) => setTempSort(e.target.value)}
                    >
                      <option value="relevance">Relevance</option>
                      <option value="newest">Newest</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="price_desc">Price: High to Low</option>
                      <option value="rating_desc">Top Rated</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={cancelModal}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={applyFiltersFromModal}
                >
                  Apply Filters
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hero */}
      <div
        className="text-center d-flex align-items-center justify-content-center"
        style={{
          height: heroHeight,
          background:
            "linear-gradient( rgba(3,37,65,0.55), rgba(3,37,65,0.55) ), url('https://images.unsplash.com/photo-1507525428034-b723cf961d3e') center/cover no-repeat",
          color: "white",
        }}
      >
        <div className="p-4 rounded-4" style={{ maxWidth: 1100 }}>
          <motion.h1
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
            className="fw-bold display-5"
          >
            Rich Drop — Premium Hydration
          </motion.h1>
          <p className="lead mt-3" style={{ opacity: 0.95 }}>
            Explore curated purifiers, parts, and accessories — best offers
            updated daily.
          </p>
        </div>
      </div>

      {/* Products grid */}
      <div className="container my-5">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h2 className="fw-bold mb-0 text-primary">Top Deals for You</h2>
          <small className="text-muted">
            {loadingProducts ? "Loading..." : `${totalResults} items`}
          </small>
        </div>

        {serverError && <div className="alert alert-danger">{serverError}</div>}

        <div className="row g-4">
          {visibleProducts && visibleProducts.length ? (
            visibleProducts.map((product) => (
              <ProductCard
                key={product._id || product.id}
                product={product}
                onAddToCart={() => handleAddToCart(product)}
                imageHeight={cardImageHeight}
              />
            ))
          ) : (
            <div className="col-12">
              <div className="text-center py-5 text-muted">
                {loadingProducts ? "Loading products..." : "No products found."}
              </div>
            </div>
          )}
        </div>

        {/* Pagination */}
        <div className="d-flex justify-content-between align-items-center mt-4">
          <div>
            <small className="text-muted">
              Showing page {page} of {totalPages}
            </small>
          </div>
          <div>
            <button
              className="btn btn-outline-secondary me-2"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              Previous
            </button>
            <button
              className="btn btn-outline-secondary"
              disabled={page >= totalPages}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer
        className="text-center py-4"
        style={{ background: "#0a1a2f", color: "#fff" }}
      >
        <p className="mb-1">💧 Rich Drop — Premium Hydration</p>
        <small>© 2025 Rich Drop. All Rights Reserved.</small>
      </footer>

      {/* WhatsApp */}
      <a
        href="https://wa.me/9843515552"
        target="_blank"
        rel="noopener noreferrer"
        className="position-fixed"
        style={{
          bottom: "22px",
          right: "22px",
          background: "#25D366",
          color: "white",
          borderRadius: "50%",
          width: "64px",
          height: "64px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "30px",
          boxShadow: "0 6px 18px rgba(0,0,0,0.25)",
          zIndex: 2000,
        }}
        aria-label="Contact on WhatsApp"
      >
        <FaWhatsapp />
      </a>
    </div>
  );
}

// ProductCard component with larger image and tasteful shadow
function ProductCard({ product, onAddToCart, imageHeight = 220 }) {
  const [loaded, setLoaded] = useState(false);
  // product.image and product.images are normalized by fetchProducts/getImageUrl
  const src =
    product.image ||
    (product.images && product.images[0]) ||
    `/placeholder.png`;

  return (
    <motion.div
      className="col-6 col-sm-6 col-md-4 col-lg-3"
      whileHover={{ y: -6, scale: 1.02 }}
      style={{ display: "flex" }}
    >
      <div
        className="card border-0 shadow-sm h-100 rounded-4"
        style={{ flex: 1 }}
      >
        <div
          style={{
            height: imageHeight,
            overflow: "hidden",
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
            background: "#f7f9fb",
            display: "grid",
            placeItems: "center",
          }}
        >
          <img
            src={src}
            className="card-img-top"
            alt={product.name || product.title || "Product"}
            style={{
              height: "100%",
              width: "100%",
              objectFit: "cover",
              transition: "opacity 0.36s ease",
              opacity: loaded ? 1 : 0,
            }}
            onLoad={() => setLoaded(true)}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = "/placeholder.png";
              setLoaded(true);
            }}
          />
        </div>

        <div className="card-body d-flex flex-column">
          <div style={{ minHeight: 54 }}>
            <h6 className="fw-semibold text-dark" style={{ fontSize: 15 }}>
              {product.name || product.title}
            </h6>
            <div
              className="small text-muted"
              style={{ fontSize: 13, marginTop: 6 }}
            >
              {product.category || ""}
            </div>
          </div>

          <div className="d-flex align-items-center justify-content-between mt-3">
            <div>
              <div className="text-primary fs-5 fw-bold">
                ₹ {product.price || product.mrp || 0}
              </div>
              {product.mrp && product.mrp !== product.price ? (
                <div
                  className="small text-muted"
                  style={{ textDecoration: "line-through" }}
                >
                  ₹ {product.mrp}
                </div>
              ) : null}
            </div>

            <button
              className="btn btn-primary rounded-pill px-3"
              onClick={onAddToCart}
              style={{ whiteSpace: "nowrap" }}
            >
              Add to Cart
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

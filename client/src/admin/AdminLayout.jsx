// client/src/admin/AdminLayout.jsx
import { useEffect, useState } from "react";
import {
  FaBars,
  FaBoxOpen,
  FaEnvelopeOpenText,
  FaMoneyCheckAlt,
  FaSearch,
  FaSyncAlt,
  FaTachometerAlt,
  FaTags,
  FaUserCircle,
  FaUsers,
} from "react-icons/fa";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import socket, { ensureConnected } from "../socket";

/**
 * AdminLayout
 *
 * Responsive admin shell with:
 * - collapsible sidebar on small screens
 * - topbar with search, refresh and profile menu
 * - Bootstrap-based, minimal custom styles
 *
 * This version adds a "Requests" nav item and a small realtime badge that
 * increments when the server emits `request:new`. Badge clears when the user
 * navigates to /admin/requests.
 */

export default function AdminLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newRequestsCount, setNewRequestsCount] = useState(0);
  const navigate = useNavigate();

  // nav items: keep stable order & icons
  const navItems = [
    { to: "/admin/dashboard", label: "Dashboard", icon: <FaTachometerAlt /> },
    { to: "/admin/requests", label: "Requests", icon: <FaEnvelopeOpenText /> },
    { to: "/admin/users", label: "Users", icon: <FaUsers /> },
    { to: "/admin/orders", label: "Orders", icon: <FaBoxOpen /> },
    { to: "/admin/payments", label: "Payments", icon: <FaMoneyCheckAlt /> },
    { to: "/admin/products", label: "Products", icon: <FaTags /> },
  ];

  useEffect(() => {
    // ensure socket online and listen for request:new
    try {
      ensureConnected();
    } catch (e) {}

    const onNew = (doc) => {
      // simple increment — if admin currently on requests page, skip increment
      try {
        if (window.location.pathname === "/admin/requests") {
          // optionally refresh view via custom event or let the requests page listen directly
          return;
        }
      } catch (e) {}
      setNewRequestsCount((v) => v + 1);
    };

    try {
      if (socket) {
        socket.on("request:new", onNew);
      }
    } catch (e) {}

    return () => {
      try {
        if (socket) socket.off("request:new", onNew);
      } catch (e) {}
    };
  }, []);

  // When user navigates to requests page, clear badge
  const handleNavClick = (to) => {
    if (to === "/admin/requests") setNewRequestsCount(0);
    setSidebarOpen(false);
    // allow NavLink to handle navigation, but we also call navigate for mobile button clicks sometimes
    navigate(to);
  };

  return (
    <div
      className="d-flex"
      style={{ minHeight: "100vh", background: "#f6f8fb" }}
    >
      {/* Sidebar */}
      <aside
        className={`bg-white border-end shadow-sm ${
          sidebarOpen ? "position-fixed zindex-1030" : ""
        }`}
        style={{
          width: 260,
          top: 0,
          bottom: 0,
          left: sidebarOpen ? 0 : undefined,
          transition: "transform .18s ease",
        }}
      >
        <div className="p-3 d-flex align-items-center">
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              background: "#4f46e5",
              marginRight: 12,
            }}
            className="d-flex align-items-center justify-content-center"
          >
            <span style={{ color: "#fff", fontWeight: 700 }}>RD</span>
          </div>
          <div>
            <div className="fw-bold">RichDrop Admin</div>
            <small className="text-muted">Control center</small>
          </div>

          {/* hide toggle on large screens */}
          <button
            className="btn btn-sm btn-light ms-auto d-lg-none"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            ✕
          </button>
        </div>

        <nav className="nav flex-column px-2">
          {navItems.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              className={({ isActive }) =>
                `nav-link d-flex align-items-center rounded ${
                  isActive ? "active bg-light" : "text-dark"
                }`
              }
              style={{ padding: "10px 12px", margin: "4px 6px" }}
              onClick={(e) => {
                // NavLink will handle navigation; also clear/close sidebar
                if (it.to === "/admin/requests") setNewRequestsCount(0);
                setSidebarOpen(false);
              }}
            >
              <span
                className="me-3"
                style={{ width: 18, textAlign: "center" }}
                aria-hidden
              >
                {it.icon}
              </span>
              <span style={{ flex: 1 }}>{it.label}</span>

              {/* show realtime badge for requests */}
              {it.to === "/admin/requests" && newRequestsCount > 0 && (
                <span
                  className="badge rounded-pill"
                  style={{
                    background: "#dc3545",
                    color: "#fff",
                    fontWeight: 700,
                    minWidth: 26,
                    textAlign: "center",
                  }}
                  title={`${newRequestsCount} new`}
                >
                  {newRequestsCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="px-3 mt-auto mb-3">
          <Link to="/" className="small text-decoration-none text-muted">
            ← Back to storefront
          </Link>
        </div>
      </aside>

      {/* Overlay for small screen when sidebar open */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.25)",
            zIndex: 1020,
          }}
          className="d-lg-none"
        />
      )}

      {/* Main area */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Topbar */}
        <header
          className="d-flex align-items-center justify-content-between px-3 py-2 border-bottom bg-white"
          style={{ gap: 12 }}
        >
          <div className="d-flex align-items-center" style={{ gap: 12 }}>
            {/* mobile hamburger */}
            <button
              className="btn btn-outline-secondary d-lg-none"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <FaBars />
            </button>

            <div className="d-none d-lg-block">
              <h5 className="mb-0">Admin Console</h5>
              <small className="text-muted">Overview & management</small>
            </div>

            {/* compact search */}
            <div
              className="input-group ms-3 d-none d-md-flex"
              style={{ width: 360 }}
            >
              <span className="input-group-text bg-white border-end-0">
                <FaSearch />
              </span>
              <input
                className="form-control border-start-0"
                placeholder="Search products, orders, users..."
                aria-label="Search"
              />
            </div>
          </div>

          <div className="d-flex align-items-center" style={{ gap: 8 }}>
            <button
              className="btn btn-sm btn-outline-secondary"
              onClick={() => window.location.reload()}
              title="Refresh dashboard"
            >
              <FaSyncAlt className="me-1" />
              Refresh
            </button>

            <div className="dropdown">
              <button
                className="btn btn-sm btn-outline-primary dropdown-toggle d-flex align-items-center"
                id="adminProfileDropdown"
                data-bs-toggle="dropdown"
                aria-expanded="false"
                title="Account"
              >
                <FaUserCircle className="me-2" />
                <span className="d-none d-md-inline">Admin</span>
              </button>
              <ul
                className="dropdown-menu dropdown-menu-end"
                aria-labelledby="adminProfileDropdown"
              >
                <li>
                  <Link className="dropdown-item" to="/admin/profile">
                    Account settings
                  </Link>
                </li>
                <li>
                  <Link className="dropdown-item" to="/">
                    View store
                  </Link>
                </li>
                <li>
                  <hr className="dropdown-divider" />
                </li>
                <li>
                  <a
                    className="dropdown-item text-danger"
                    href="/logout"
                    onClick={(e) => e.preventDefault()}
                  >
                    Sign out
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="p-3" style={{ minHeight: "calc(100vh - 64px)" }}>
          <div className="container-fluid">{children || <Outlet />}</div>
        </main>
      </div>
    </div>
  );
}

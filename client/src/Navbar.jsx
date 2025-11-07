// client/src/Navbar.jsx
import React, { useContext } from "react";
import { Link, NavLink } from "react-router-dom";
import AuthContext from "./context/AuthContext"; // safe if file exists

export default function Navbar() {
  const authCtx = useContext(AuthContext || React.createContext(null));
  const user = authCtx?.user;

  const navButtonClass = ({ isActive }) =>
    isActive ? "btn btn-outline-light active" : "btn btn-outline-light";

  return (
    <>
      <nav className="navbar navbar-dark bg-dark sticky-top shadow">
        <div className="container-fluid">
          {/* Three bars → opens sidebar */}
          <button
            className="btn btn-dark me-2"
            type="button"
            data-bs-toggle="offcanvas"
            data-bs-target="#sideMenu"
            aria-controls="sideMenu"
          >
            <span className="navbar-toggler-icon"></span>
          </button>

          <Link className="navbar-brand fw-bold" to="/">
            RICH DROP
          </Link>

          <div className="d-flex align-items-center gap-2">
            <NavLink
              to="/account"
              className={navButtonClass}
              aria-label="Account"
            >
              {user?.name ? `${user.name.split(" ")[0]}` : "Account"}
            </NavLink>

            <Link className="btn btn-outline-light" to="/cart">
              🛒 Cart
            </Link>
          </div>
        </div>
      </nav>

      {/* Offcanvas Sidebar */}
      <div
        className="offcanvas offcanvas-start"
        tabIndex="-1"
        id="sideMenu"
        aria-labelledby="sideMenuLabel"
      >
        <div className="offcanvas-header bg-dark text-white">
          <h5 className="offcanvas-title" id="sideMenuLabel">
            Hello, {user?.name ? user.name.split(" ")[0] : "Guest"}
          </h5>
          <button
            type="button"
            className="btn-close btn-close-white"
            data-bs-dismiss="offcanvas"
            aria-label="Close"
          ></button>
        </div>
        <div className="offcanvas-body">
          <h6 className="text-uppercase text-muted">Trending</h6>
          <ul className="list-unstyled">
            <li>
              <Link className="dropdown-item" to="/bestsellers">
                Bestsellers
              </Link>
            </li>
            <li>
              <Link className="dropdown-item" to="/new-releases">
                New Releases
              </Link>
            </li>
            <li>
              <Link className="dropdown-item" to="/movers-shakers">
                Movers & Shakers
              </Link>
            </li>
          </ul>
          <hr />
          <h6 className="text-uppercase text-muted">Shop by Category</h6>
          <ul className="list-unstyled">
            <li>
              <Link className="dropdown-item" to="/domestic-ro#products">
                Water Purifiers
              </Link>
            </li>
            <li>
              <Link className="dropdown-item" to="/domestic-spares#products">
                Filters & Cartridges
              </Link>
            </li>
            <li>
              <Link className="dropdown-item" to="/accessories#products">
                Accessories
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}

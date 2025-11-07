// client/src/CartPage.jsx
import { useEffect } from "react";
import {
  FaArrowLeft,
  FaMinus,
  FaPlus,
  FaShoppingCart,
  FaTrash,
} from "react-icons/fa";
import { Link, useNavigate } from "react-router-dom";
import { useCart } from "./CartContext";

export default function CartPage() {
  const navigate = useNavigate();
  const {
    cart = [],
    removeFromCart,
    clearCart,
    updateQuantity,
    increaseQty,
    decreaseQty,
    totalItems,
    totalPrice,
    fetchCart,
  } = useCart() ?? {};

  useEffect(() => {
    if (typeof fetchCart === "function")
      fetchCart().catch((e) => console.warn(e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleProceed = () => navigate("/checkout");

  const handleIncrease = (id) => {
    if (typeof increaseQty === "function") increaseQty(id);
    else {
      const item = cart.find((c) => String(c.id) === String(id));
      updateQuantity && updateQuantity(id, (Number(item?.quantity) || 0) + 1);
    }
  };

  const handleDecrease = (id) => {
    if (typeof decreaseQty === "function") decreaseQty(id);
    else {
      const item = cart.find((c) => String(c.id) === String(id));
      updateQuantity &&
        updateQuantity(id, Math.max(1, (Number(item?.quantity) || 1) - 1));
    }
  };

  const handleQtyChange = (id, value) => {
    const v = Math.max(1, Math.floor(Number(value) || 1));
    updateQuantity && updateQuantity(id, v);
  };

  // helper to render build details (safe for user + admin)
  const renderBuildDetails = (details) => {
    if (!details) return null;

    if (Array.isArray(details)) {
      return (
        <div className="mt-2 small text-muted">
          <strong>Build details:</strong>
          <ul className="mb-0 mt-1 ps-3">
            {details.map((d, i) => (
              <li key={i}>
                {d.category ? (
                  <>
                    <strong>{d.category}:</strong>{" "}
                    {d.choice || d.name || d.value || ""}
                  </>
                ) : (
                  <>{d.choice || d.name || d.value || ""}</>
                )}
                {d.price ? (
                  <span className="text-primary">
                    {" "}
                    — ₹{Number(d.price).toLocaleString()}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (typeof details === "object") {
      return (
        <div className="mt-2 small text-muted">
          <strong>Build details:</strong>
          <ul className="mb-0 mt-1 ps-3">
            {Object.entries(details).map(([k, v], i) => (
              <li key={i}>
                <strong>{k}:</strong>{" "}
                {typeof v === "object" ? JSON.stringify(v) : String(v)}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (typeof details === "string") {
      return (
        <div className="mt-2 small text-muted">
          <strong>Build details:</strong> {details}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="container py-5" style={{ minHeight: "100vh" }}>
      <div className="d-flex justify-content-between align-items-center mb-4">
        <h2 className="fw-bold">
          <FaShoppingCart className="me-2 text-primary" />
          My Shopping Cart
        </h2>
        <Link to="/dashboard" className="btn btn-outline-primary rounded-pill">
          <FaArrowLeft className="me-2" /> Back to Dashboard
        </Link>
      </div>

      {!cart || cart.length === 0 ? (
        <div className="text-center py-5">
          <h4 className="mb-3">🛒 Your cart is empty!</h4>
          <Link to="/domestic-ro" className="btn btn-primary rounded-pill">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="row g-4">
          {/* Items */}
          <div className="col-lg-8">
            <div className="card shadow-sm rounded-4 p-3">
              {cart.map((item) => {
                const id = String(item.id ?? item._id ?? item.productId ?? "");
                const name =
                  item.name ?? (item.product && item.product.name) ?? id;
                const price = Number(
                  item.price ?? (item.product && item.product.price) ?? 0
                );
                const qty = Number(item.quantity ?? 1);

                return (
                  <div
                    key={id}
                    className="d-flex align-items-center border-bottom py-3"
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt={name}
                        width="90"
                        height="90"
                        style={{ objectFit: "cover", borderRadius: 8 }}
                        className="me-3"
                      />
                    )}
                    <div className="flex-grow-1">
                      <div className="d-flex justify-content-between align-items-start">
                        <h6 className="fw-bold mb-1">{name}</h6>
                        <div className="text-muted small">SKU: {id}</div>
                      </div>

                      {/* 🧩 Show Custom Build Details if present */}
                      {renderBuildDetails(item.details)}

                      <div className="d-flex align-items-center mt-2">
                        <button
                          className="btn btn-sm btn-outline-secondary me-2"
                          onClick={() => handleDecrease(id)}
                          disabled={qty <= 1}
                        >
                          <FaMinus />
                        </button>

                        <input
                          type="number"
                          value={qty}
                          min={1}
                          onChange={(e) => handleQtyChange(id, e.target.value)}
                          className="form-control text-center"
                          style={{ width: 80 }}
                        />

                        <button
                          className="btn btn-sm btn-outline-secondary ms-2"
                          onClick={() => handleIncrease(id)}
                        >
                          <FaPlus />
                        </button>

                        <button
                          onClick={() => removeFromCart && removeFromCart(id)}
                          className="btn btn-sm btn-outline-danger rounded-pill ms-4"
                        >
                          <FaTrash className="me-1" /> Remove
                        </button>
                      </div>

                      <div className="mt-2 text-muted">
                        ₹ {price} × {qty} ={" "}
                        <strong>₹ {(price * qty).toLocaleString()}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Summary */}
          <div className="col-lg-4">
            <div className="card shadow-sm rounded-4 p-4 sticky-top">
              <h5 className="fw-bold">Order Summary</h5>
              <hr />
              <p className="d-flex justify-content-between mb-2">
                <span>Total Items:</span>
                <span>
                  {totalItems ??
                    cart.reduce((s, it) => s + (Number(it.quantity) || 0), 0)}
                </span>
              </p>
              <p className="d-flex justify-content-between fw-bold mb-3">
                <span>Total Price:</span>
                <span>
                  ₹{" "}
                  {(
                    totalPrice ??
                    cart.reduce(
                      (s, it) =>
                        s +
                        (Number(it.quantity) || 0) * (Number(it.price) || 0),
                      0
                    )
                  ).toLocaleString()}
                </span>
              </p>

              <div className="d-grid gap-2">
                <button
                  className="btn btn-success w-100 rounded-pill"
                  onClick={handleProceed}
                >
                  Proceed to Buy
                </button>
                <button
                  className="btn btn-outline-danger w-100 rounded-pill"
                  onClick={() => clearCart && clearCart()}
                >
                  Clear Cart
                </button>
                <Link
                  to="/domestic-ro"
                  className="btn btn-outline-primary w-100 rounded-pill"
                >
                  Continue Shopping
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

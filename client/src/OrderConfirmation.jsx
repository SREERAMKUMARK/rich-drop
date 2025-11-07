import confetti from "canvas-confetti"; // npm i canvas-confetti
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "./api";
import { safeEmit } from "./socket";

// Small SVG animated check component
function AnimatedCheck({ size = 120 }) {
  return (
    <div className="animated-check" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" width={size} height={size}>
        <circle
          className="check-circle"
          cx="60"
          cy="60"
          r="50"
          fill="none"
          strokeWidth="6"
        />
        <path
          className="check-mark"
          d="M36 62 L52 78 L86 44"
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

const STORAGE_KEY = "orders";
const ENABLE_NOTIFY = !!import.meta.env.VITE_ENABLE_NOTIFY;

function readLocalOrders() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalOrder(order) {
  try {
    if (!order) return;
    const existing = readLocalOrders();
    const id = order.orderId || order._id || order.id;
    if (!id) return;
    const found = existing.find((o) => (o.orderId || o._id || o.id) === id);
    if (found) return;
    existing.unshift(order);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(existing.slice(0, 200)));
  } catch (e) {
    // ignore
  }
}

async function tryNotifyServer(order) {
  if (!order) return;

  const endpoints = [
    "/api/admin/notify-order",
    "/api/notify-order",
    "/notify-order",
  ];

  for (const ep of endpoints) {
    try {
      await api.post(ep, { order });
      return;
    } catch (err) {
      if (err && err.response && err.response.status === 404) {
        continue;
      }
      if (process.env.NODE_ENV === "development") {
        // eslint-disable-next-line no-console
        console.warn(`notify-order ${ep} failed:`, err?.message || err);
      }
    }
  }
}

export default function OrderConfirmation() {
  const location = useLocation();
  const {
    order: stateOrder,
    orderId: stateOrderId,
    amount: stateAmount,
  } = location.state || {};

  const ranRef = useRef(new Set());
  const confettiRef = useRef(false);

  useEffect(() => {
    (async () => {
      const order = stateOrder || null;
      const orderId = stateOrderId || (order && (order.orderId || order._id));
      if (!order && !orderId) return;

      if (order) {
        saveLocalOrder(order);
      } else {
        const stub = {
          orderId: orderId,
          _id: orderId,
          amount: stateAmount || 0,
          status: "placed",
          createdAt: new Date().toISOString(),
          items: [],
        };
        saveLocalOrder(stub);
      }

      if (orderId && ranRef.current.has(orderId)) return;
      if (orderId) ranRef.current.add(orderId);

      const isLocalOrder =
        !orderId ||
        String(orderId).startsWith("LOCAL-") ||
        String(orderId).toLowerCase().includes("local") ||
        String(orderId).startsWith("TEMP-");

      if (ENABLE_NOTIFY && !isLocalOrder) {
        try {
          await tryNotifyServer(order);
        } catch (e) {
          // never block user flow
        }
      } else if (process.env.NODE_ENV === "development" && !ENABLE_NOTIFY) {
        // eslint-disable-next-line no-console
        console.info(
          "[OrderConfirmation] server notify disabled (VITE_ENABLE_NOTIFY not set)."
        );
      }

      try {
        const payload = order || {
          _id: orderId,
          orderId,
          amount: stateAmount || 0,
        };
        safeEmit("order:created", payload);
        safeEmit("order:placed", payload);
      } catch (e) {
        // ignore socket errors
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // trigger confetti once per order id (or once if no id)
  useEffect(() => {
    const displayId =
      stateOrderId || (stateOrder && (stateOrder.orderId || stateOrder._id));
    const key = displayId || "__single__";
    if (ranRef.current.has(key) && confettiRef.current) return;

    // small timeout to allow CSS animations to start first
    const t = setTimeout(() => {
      // burst confetti in multiple bursts for nice effect
      try {
        confetti({
          particleCount: 60,
          spread: 70,
          origin: { y: 0.6 },
        });
        confetti({
          particleCount: 40,
          spread: 100,
          origin: { y: 0.55 },
        });
      } catch (e) {
        // confetti lib might not be available — ignore gracefully
      }
      confettiRef.current = true;
      ranRef.current.add(key);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const displayId =
    stateOrderId || (stateOrder && (stateOrder.orderId || stateOrder._id));
  const displayAmount =
    stateAmount || (stateOrder && (stateOrder.amount || stateOrder.total));

  return (
    <div className="container py-5 text-center order-confirmation-root">
      <div className="d-flex flex-column align-items-center">
        <AnimatedCheck size={140} />

        <h2 className="fw-bold mt-3 reveal">Thank you for your order!</h2>

        {displayId ? (
          <p className="mt-3 lead reveal delay-1">
            Your order <strong>{displayId}</strong> has been placed
            successfully.
            {displayAmount && (
              <>
                {" "}
                Total paid: <strong>₹ {displayAmount}</strong>
              </>
            )}
          </p>
        ) : (
          <p className="mt-3 lead reveal delay-1">
            Your order has been placed successfully.
          </p>
        )}

        <div className="mt-4 reveal delay-2">
          <Link to="/dashboard" className="btn btn-primary rounded-pill me-2">
            Back to Dashboard
          </Link>

          {displayId && (
            <Link
              to={`/track/${displayId}`}
              className="btn btn-outline-primary rounded-pill"
              state={{
                order: stateOrder,
                orderId: displayId,
                amount: displayAmount,
              }}
            >
              Track My Order
            </Link>
          )}
        </div>
      </div>

      {/* Inline styles scoped to this component. Move to css/scss file if you prefer. */}
      <style>{`
        .animated-check { display: inline-block; }
        .check-circle {
          stroke: #198754; /* bootstrap success */
          stroke-dasharray: 314; /* 2*pi*r (approx) */
          stroke-dashoffset: 314;
          transform-origin: 50% 50%;
          animation: circle-draw 700ms ease-out forwards;
        }
        .check-mark {
          stroke: #198754;
          stroke-dasharray: 120;
          stroke-dashoffset: 120;
          animation: check-draw 500ms 650ms ease-out forwards;
        }

        @keyframes circle-draw {
          to { stroke-dashoffset: 0; }
        }
        @keyframes check-draw {
          to { stroke-dashoffset: 0; }
        }

        /* reveal small fade & slide up for text */
        .reveal { opacity: 0; transform: translateY(8px); transition: opacity 420ms ease, transform 420ms ease; }
        .reveal.delay-1 { transition-delay: 420ms; }
        .reveal.delay-2 { transition-delay: 680ms; }
        .order-confirmation-root .reveal { opacity: 1; transform: translateY(0); }

        /* Subtle pop on the check container when animation finishes */
        .animated-check svg { transition: transform 260ms ease; }
        .check-mark { filter: drop-shadow(0 6px 18px rgba(25,135,84,0.12)); }

        /* responsive tweaks */
        @media (max-width: 576px) {
          .animated-check { width: 100px; height: 100px; }
        }
      `}</style>
    </div>
  );
}

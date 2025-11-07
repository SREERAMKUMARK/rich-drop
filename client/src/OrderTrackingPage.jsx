// client/src/OrderTrackingPage.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  FaCheckCircle,
  FaCopy,
  FaDownload,
  FaPhoneAlt,
  FaSpinner,
  FaTruck,
} from "react-icons/fa";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import api from "./api";
import socket, { ensureConnected, safeEmit } from "./socket";

function formatDate(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function mockTimelineFor(order) {
  if (order && order.events && order.events.length) {
    return [...order.events].sort(
      (a, b) => new Date(b.time) - new Date(a.time)
    );
  }

  const now = new Date();
  const created = order?.createdAt
    ? new Date(order.createdAt)
    : new Date(now.getTime() - 48 * 3600 * 1000);
  const shipped = new Date(created.getTime() + 6 * 3600 * 1000);
  const inTransit = new Date(shipped.getTime() + 10 * 3600 * 1000);
  const outForDelivery = new Date(inTransit.getTime() + 18 * 3600 * 1000);
  const delivered = new Date(outForDelivery.getTime() + 6 * 3600 * 1000);

  const base = [
    {
      label: "Order placed",
      time: created.toISOString(),
      location: order?.shipping?.city || "Origin",
    },
    {
      label: "Shipped from warehouse",
      time: shipped.toISOString(),
      location: "Origin Warehouse",
    },
    {
      label: "In transit",
      time: inTransit.toISOString(),
      location: "On the way",
    },
    {
      label: "Out for delivery",
      time: outForDelivery.toISOString(),
      location: order?.shipping?.city || "Destination City",
    },
    {
      label: "Delivered",
      time: delivered.toISOString(),
      location: order?.shipping?.city || "Destination City",
    },
  ];

  const status = (order?.status || "Placed").toLowerCase();
  if (status.includes("delivered")) return base.slice(0, 5).reverse();
  if (status.includes("out")) return base.slice(0, 4).reverse();
  if (status.includes("ship") || status.includes("shipped"))
    return base.slice(0, 3).reverse();
  if (status.includes("processing") || status.includes("placed"))
    return base.slice(0, 1).reverse();
  return base.slice(0, 3).reverse();
}

/* Helper: read shipping draft stored by CheckoutPage */
function readShippingDraft(orderId) {
  if (typeof window === "undefined") return null;
  try {
    if (orderId) {
      const key = `shipping_draft:${orderId}`;
      const raw = localStorage.getItem(key);
      if (raw) {
        try {
          return JSON.parse(raw);
        } catch {}
      }
    }
    const legacy =
      localStorage.getItem("shippingDraft") ||
      localStorage.getItem("shipping_draft");
    if (legacy) {
      try {
        return JSON.parse(legacy);
      } catch {}
    }
  } catch (e) {}
  return null;
}

export default function OrderTrackingPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [order, setOrder] = useState(() => {
    try {
      const s = location && location.state;
      if (s && s.order) return s.order;
    } catch {}
    return null;
  });
  const [loading, setLoading] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [copied, setCopied] = useState(false);

  const currentOrderIdRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!order && !orderId) return;
    if (
      order &&
      (!order.shipping || Object.keys(order.shipping).length === 0)
    ) {
      const draft = readShippingDraft(order.orderId || order._id || orderId);
      if (draft) {
        setOrder((prev) => ({
          ...(prev || {}),
          shipping: { ...(prev?.shipping || {}), ...draft },
        }));
      }
    }
  }, [order, orderId]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;

    async function fetchOrder() {
      if (order && (order._id === orderId || order.orderId === orderId)) {
        currentOrderIdRef.current = orderId;
        try {
          ensureConnected();
          safeEmit("joinOrderRoom", orderId);
        } catch {}
        if (!order.shipping || Object.keys(order.shipping).length === 0) {
          const draft = readShippingDraft(
            order.orderId || order._id || orderId
          );
          if (draft) {
            setOrder((prev) => ({
              ...(prev || {}),
              shipping: { ...(prev?.shipping || {}), ...draft },
            }));
          }
        }
        return;
      }

      setLoading(true);
      try {
        try {
          const res = await api.get(
            `/api/orders/${encodeURIComponent(orderId)}`
          );
          if (!cancelled && res?.data) {
            const o = res.data.order || res.data;
            const draft = readShippingDraft(o.orderId || o._id || orderId);
            if (
              draft &&
              (!o.shipping || Object.keys(o.shipping).length === 0)
            ) {
              o.shipping = { ...(o.shipping || {}), ...draft };
            }
            setOrder(o);
            currentOrderIdRef.current = orderId;
            try {
              ensureConnected();
              safeEmit("joinOrderRoom", orderId);
            } catch {}
            return;
          }
        } catch (e) {}

        try {
          const res2 = await api.get(
            `/api/admin/orders/${encodeURIComponent(orderId)}`
          );
          if (!cancelled && res2?.data) {
            const o2 = res2.data.order || res2.data;
            const draft = readShippingDraft(o2.orderId || o2._id || orderId);
            if (
              draft &&
              (!o2.shipping || Object.keys(o2.shipping).length === 0)
            ) {
              o2.shipping = { ...(o2.shipping || {}), ...draft };
            }
            setOrder(o2);
            currentOrderIdRef.current = orderId;
            try {
              ensureConnected();
              safeEmit("joinOrderRoom", orderId);
            } catch {}
            return;
          }
        } catch (e) {}

        if (!cancelled) setOrder(null);
      } catch (err) {
        console.error("Fetch order error", err);
        if (!cancelled) setOrder(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchOrder();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    const onShippingUpdate = (payload) => {
      if (!payload) return;
      const pid =
        payload.orderId ||
        payload?.order?.orderId ||
        payload?.order?._id ||
        payload?.order?.id ||
        payload?._id;
      if (!pid) return;
      if (String(pid) !== String(orderId)) return;

      setOrder((prev) => {
        const merged = {
          ...(prev || {}),
          ...(payload.order || (payload && payload._id ? payload : {})),
          shipping: {
            ...(prev?.shipping || {}),
            ...(payload.shipping ||
              (payload.order && payload.order.shipping) ||
              {}),
          },
          status: payload.status || payload?.order?.status || prev?.status,
          events: [...(prev?.events || []), ...(payload.events || [])],
          updatedAt: payload.updatedAt || new Date().toISOString(),
        };
        return merged;
      });
    };

    const onOrderUpdated = (payload) => {
      if (!payload) return;
      const pid =
        payload._id || payload.orderId || payload.id || payload._id || null;
      if (!pid) return;
      if (String(pid) !== String(orderId)) return;
      const draft = readShippingDraft(
        payload.orderId || payload._id || orderId
      );
      const merged =
        draft &&
        (!payload.shipping || Object.keys(payload.shipping).length === 0)
          ? {
              ...(payload || {}),
              shipping: { ...(payload.shipping || {}), ...draft },
            }
          : payload;
      setOrder((prev) => ({ ...(prev || {}), ...(merged || {}) }));
    };

    const onConnect = () => {
      if (currentOrderIdRef.current) {
        try {
          safeEmit("joinOrderRoom", currentOrderIdRef.current);
        } catch {}
      }
    };

    try {
      ensureConnected();
    } catch {}
    if (socket) {
      socket.on("shipping:update", onShippingUpdate);
      socket.on("order:updated", onOrderUpdated);
      socket.on("connect", onConnect);
    }

    return () => {
      try {
        if (socket) {
          socket.off("shipping:update", onShippingUpdate);
          socket.off("order:updated", onOrderUpdated);
          socket.off("connect", onConnect);
        }
      } catch {}
    };
  }, [orderId]);

  const timeline = useMemo(
    () => (order ? mockTimelineFor(order) : []),
    [order]
  );

  const subtotal = useMemo(() => {
    if (!order?.items) return 0;
    return order.items.reduce(
      (s, it) => s + Number(it.price || 0) * Number(it.quantity || 1),
      0
    );
  }, [order]);

  const discountAmount = useMemo(() => {
    const d = Number(order?.discount ?? order?.discountAmount ?? 0);
    return isNaN(d) ? 0 : d;
  }, [order]);

  const shippingCost = useMemo(() => {
    const s =
      Number(order?.shipping?.shippingCost ?? order?.shippingCost ?? 0) || 0;
    return isNaN(s) ? 0 : s;
  }, [order]);

  const gstPercent = useMemo(() => {
    const p = Number(order?.gstPercent ?? order?.taxPercent ?? 18);
    return isNaN(p) ? 18 : p;
  }, [order]);

  const gstAmount = useMemo(() => {
    const g = Number(order?.gstAmount ?? order?.tax ?? order?.taxAmount);
    if (!isNaN(g) && g > 0) return g;
    const taxable = Math.max(0, subtotal - discountAmount);
    return Math.round((taxable * gstPercent) / 100);
  }, [order, subtotal, discountAmount, gstPercent]);

  const copyTracking = async (courier) => {
    const awb =
      courier?.awb || courier?.tracking || order?.trackingId || order?.tracking;
    if (!awb) return;
    try {
      await navigator.clipboard.writeText(awb);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Tracking number: " + awb);
    }
  };

  async function ensureHtml2PdfLoaded() {
    if (typeof window === "undefined") throw new Error("No window");
    if (window.html2pdf) return;
    const CDN =
      "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
    const existing = Array.from(document.getElementsByTagName("script")).find(
      (s) => s.src && s.src.includes("html2pdf")
    );
    if (!existing) {
      const s = document.createElement("script");
      s.type = "text/javascript";
      s.async = true;
      s.src = CDN;
      document.head.appendChild(s);
    }
    await new Promise((resolve, reject) => {
      const start = Date.now();
      const check = () => {
        if (window.html2pdf) return resolve();
        if (Date.now() - start > 10000)
          return reject(new Error("html2pdf load timeout"));
        setTimeout(check, 50);
      };
      check();
    });
  }

  // Improved PDF generator: full-page, right-side totals visible, watermark
  async function downloadInvoicePDF(orderToUse) {
    if (!orderToUse) return;
    setGeneratingPdf(true);

    try {
      await ensureHtml2PdfLoaded();
    } catch (err) {
      console.error("Failed to load html2pdf", err);
      alert("Unable to load PDF generator. Please check your network.");
      setGeneratingPdf(false);
      return;
    }

    const escapeHTML = (s) =>
      s === null || typeof s === "undefined"
        ? ""
        : String(s)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");

    const items = orderToUse.items || [];
    let localSubtotal = 0;
    for (const it of items) {
      const qty = Number(it.quantity || it.qty || 1);
      const unit = Number(it.price || it.unitPrice || 0);
      localSubtotal += qty * unit;
    }

    const shippingC =
      Number(
        orderToUse.shipping?.shippingCost ??
          orderToUse.shippingCost ??
          orderToUse.shippingCostAmount ??
          0
      ) || 0;
    const discount =
      Number(orderToUse.discount ?? orderToUse.discountAmount ?? 0) || 0;
    const GST_PERCENT = Number(
      orderToUse.gstPercent ?? orderToUse.taxPercent ?? 18
    );
    const providedTax = Number(
      orderToUse.gstAmount ?? orderToUse.taxAmount ?? orderToUse.tax ?? NaN
    );
    const tax =
      !isNaN(providedTax) && providedTax >= 0
        ? Math.round(providedTax)
        : Math.round(
            (Math.max(0, localSubtotal - discount) * GST_PERCENT) / 100
          );

    const total = Math.round(localSubtotal - discount + shippingC + tax);

    const company = "RICH DROP";
    const invoiceNumber = escapeHTML(
      orderToUse.orderId || orderToUse._id || ""
    );
    const invoiceDate = escapeHTML(formatDate(orderToUse.createdAt));
    const billing = orderToUse.shipping || {};
    const customerName = escapeHTML(
      billing.fullName ||
        orderToUse.userName ||
        orderToUse.customer ||
        billing.name ||
        ""
    );
    const billingAddress = [
      billing.addressLine1,
      billing.addressLine2,
      billing.city,
      billing.state,
      billing.pincode,
    ]
      .filter(Boolean)
      .map(escapeHTML)
      .join(", ");
    const phone = escapeHTML(billing.phone || orderToUse.phone || "");

    const container = document.createElement("div");
    // A4-ish: width 794px; height ~1123px - fits nicely for html2pdf -> jsPDF
    container.style.width = "794px";
    container.style.minHeight = "1123px";
    container.style.margin = "0 auto";
    container.style.padding = "28px";
    container.style.background = "#fff";
    container.style.color = "#222";
    container.style.fontFamily = "Arial, Helvetica, sans-serif";
    container.style.fontSize = "12px";
    container.style.boxSizing = "border-box";
    container.style.position = "relative";
    container.style.overflow = "hidden";

    // build items rows with tighter paddings to fit longer names
    let itemsRows = "";
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const name = escapeHTML(it.name || it.title || "");
      const qty = Number(it.quantity || it.qty || 1);
      const unit = Number(it.price || it.unitPrice || 0);
      const taxable = qty * unit;
      itemsRows += `<tr>
        <td style="padding:8px 10px; border-bottom:1px solid #eee; width:36px;">${
          i + 1
        }.</td>
        <td style="padding:8px 10px; border-bottom:1px solid #eee; text-align:left;">${name}</td>
        <td style="padding:8px 10px; text-align:right; border-bottom:1px solid #eee; width:60px;">${qty}</td>
        <td style="padding:8px 10px; text-align:right; border-bottom:1px solid #eee; width:110px;">₹ ${unit.toFixed(
          2
        )}</td>
        <td style="padding:8px 10px; text-align:right; border-bottom:1px solid #eee; width:120px;">₹ ${taxable.toFixed(
          2
        )}</td>
      </tr>`;
    }
    if (!itemsRows) {
      itemsRows =
        '<tr><td colspan="5" style="padding:16px; text-align:center; color:#777">No items</td></tr>';
    }

    container.innerHTML = `
      <!-- Watermark -->
      <div style="
        position:absolute;
        left:50%;
        top:54%;
        transform:translate(-50%,-50%) rotate(-28deg);
        font-size:160px;
        font-weight:800;
        color: rgba(200,200,200,0.06);
        pointer-events:none;
        z-index:0;
        white-space:nowrap;
        letter-spacing:8px;
      ">RICH DROP</div>

      <div style="position:relative; z-index:1;">

        <!-- Header -->
        <div style="display:flex; gap:16px; align-items:flex-start; margin-bottom:18px;">
          <div style="flex: 1 1 60%; min-width:360px;">
            <div style="font-size:20px; font-weight:800; color:#b83b2f;">${escapeHTML(
              company
            )}</div>
            <div style="margin-top:6px; color:#666; font-size:12px; line-height:1.35;">
              ${escapeHTML(
                orderToUse.companyAddress ||
                  "152/ KumarGarden, Lakkapuram, Erode."
              )}
              <div style="margin-top:6px;">Phone: ${escapeHTML(
                orderToUse.companyPhone || "+91-9843515552"
              )}</div>
              <div>Email: ${escapeHTML(
                orderToUse.companyEmail || "richdrop1@gmail.com"
              )}</div>
            </div>
          </div>

          <div style="flex: 0 0 34%; min-width:220px; text-align:right;">
            <div style="font-size:18px; font-weight:800; color:#b83b2f;">Total ₹ ${total.toFixed(
              2
            )}</div>
            <div style="margin-top:10px; font-size:12px; color:#555;">
              <div>Invoice Date: <strong>${invoiceDate}</strong></div>
              <div>Invoice No: <strong>${invoiceNumber}</strong></div>
            </div>
          </div>
        </div>

        <!-- Bill & Shipping -->
        <div style="display:flex; gap:20px; margin-bottom:14px;">
          <div style="flex:1; border:1px solid #eee; padding:12px; border-radius:6px;">
            <div style="font-weight:700; margin-bottom:6px;">Bill To</div>
            <div style="color:#333; font-weight:700;">${customerName}</div>
            <div style="color:#666; font-size:12px; margin-top:6px;">${billingAddress}</div>
            <div style="color:#666; font-size:12px; margin-top:6px;">Phone: ${phone}</div>
          </div>

          <div style="flex:0 0 280px; border:1px solid #eee; padding:12px; border-radius:6px;">
            <div style="font-weight:700; margin-bottom:6px;">Shipping</div>
            <div style="color:#666; font-size:12px;">${billingAddress}</div>
            <div style="color:#666; font-size:12px; margin-top:6px;">Phone: ${phone}</div>
            <div style="margin-top:8px; font-weight:700; color:#333;">Shipping Charge: ₹ ${Number(
              shippingC || 0
            ).toFixed(2)}</div>
          </div>
        </div>

        <!-- Items table -->
        <div style="margin-bottom:6px;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#faf7f6; color:#333;">
                <th style="text-align:left; padding:10px 12px; width:36px;">#</th>
                <th style="text-align:left; padding:10px 12px;">Item</th>
                <th style="text-align:right; padding:10px 12px; width:60px;">Qty</th>
                <th style="text-align:right; padding:10px 12px; width:110px;">Rate/Item(₹)</th>
                <th style="text-align:right; padding:10px 12px; width:120px;">Taxable Value(₹)</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRows}
            </tbody>
          </table>
        </div>

        <!-- Totals block on right -->
        <div style="display:flex; justify-content:flex-end; margin-top:8px;">
          <div style="width:360px; border-radius:6px; border:1px solid #eee; padding:14px; background:#fafafa;">
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Subtotal</div>
              <div style="font-weight:700;">₹ ${localSubtotal.toFixed(2)}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Discount</div>
              <div style="font-weight:700;">- ₹ ${Number(discount || 0).toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Shipping</div>
              <div style="font-weight:700;">₹ ${Number(shippingC || 0).toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">GST (${GST_PERCENT}%)</div>
              <div style="font-weight:700;">₹ ${Number(tax || 0).toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; font-weight:800; border-top:1px dashed #e6e6e6; padding-top:10px; margin-top:8px;">
              <div>Total (incl. GST ${GST_PERCENT}%)</div>
              <div>₹ ${total.toFixed(2)}</div>
            </div>
          </div>
        </div>

        <!-- Footer rows -->
        <div style="margin-top:20px; display:flex; justify-content:space-between; align-items:center;">
          <div style="color:#666; font-size:12px;">
            <div><strong>Taxable amount</strong></div>
            <div style="margin-top:6px;">₹ ${Math.max(
              0,
              localSubtotal - discount
            ).toFixed(2)}</div>
          </div>

          <div style="text-align:right; color:#666; font-size:12px;">
            <div>Invoice Total (In words)</div>
            <div style="font-weight:700; margin-top:6px;">${escapeHTML(
              orderToUse.amountInWords || ""
            )}</div>
          </div>
        </div>

        <div style="margin-top:26px; display:flex; justify-content:space-between; align-items:center;">
          <div style="color:#666; font-size:12px;">Notes: ${escapeHTML(
            orderToUse.notes ||
              "All payments to be made in cash. Contact us for queries."
          )}</div>
          <div style="text-align:center;">
            <div style="color:#bbb; font-size:26px; font-weight:700;">RICH DROP</div>
            <div style="margin-top:6px; font-size:12px; color:#444;">For ${escapeHTML(
              company
            )}</div>
            <div style="height:28px;"></div>
            <div style="border-top:1px solid #ccc; margin-top:8px; font-size:12px;">(Signature)</div>
          </div>
        </div>

        <div style="margin-top:14px; text-align:center; color:#999; font-size:11px;">
          ${escapeHTML(
            orderToUse.companyFooter || "Powered by RICH DROP. Address • Phone"
          )}
        </div>
      </div>
    `;

    document.body.appendChild(container);

    const opt = {
      margin: [8, 8, 8, 8],
      filename: `invoice-${
        orderToUse.orderId || orderToUse._id || Date.now()
      }.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: "pt", format: "a4", orientation: "portrait" },
    };

    try {
      // eslint-disable-next-line no-undef
      await window.html2pdf().set(opt).from(container).save();
    } catch (err) {
      console.error("html2pdf error", err);
      alert("Failed to generate PDF. Try printing the invoice instead.");
    } finally {
      container.remove();
      if (mountedRef.current) setGeneratingPdf(false);
    }
  }

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status" />
        <div className="mt-2">Loading order...</div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container py-5 text-center">
        <h4>No order found</h4>
        <p className="text-muted">
          We couldn't locate the order. Check order ID or go to My Orders.
        </p>
        <div className="mt-3">
          <button
            className="btn btn-outline-primary me-2"
            onClick={() => navigate("/my-orders")}
          >
            View My Orders
          </button>
          <button
            className="btn btn-outline-secondary"
            onClick={() => navigate("/dashboard")}
          >
            Continue Shopping
          </button>
        </div>
      </div>
    );
  }

  const isDelivered = (order.status || "").toLowerCase().includes("deliv");
  const isOutForDelivery =
    (order.status || "").toLowerCase().includes("out for") ||
    (order.status || "").toLowerCase().includes("out");
  const courier = order.courier || {
    name: "Local Courier",
    awb: order.trackingId || order.tracking,
  };

  return (
    <div
      style={{ minHeight: "100vh", background: "#f6f8fb", paddingBottom: 80 }}
    >
      <div className="bg-white shadow-sm py-3 mb-4">
        <div className="container d-flex justify-content-between align-items-center">
          <div>
            <h5 className="m-0 fw-bold">Order Tracking</h5>
            <small className="text-muted">
              Track status, courier and shipment events (real-time)
            </small>
          </div>
          <div>
            <Link to="/my-orders" className="btn btn-outline-secondary me-2">
              My Orders
            </Link>
            <Link to="/dashboard" className="btn btn-outline-primary">
              Shop
            </Link>
          </div>
        </div>
      </div>

      <div className="container">
        <div className="card p-3 mb-3">
          <div className="d-flex justify-content-between align-items-start">
            <div>
              <div className="d-flex align-items-center gap-3">
                <div>
                  {isDelivered ? (
                    <div className="fs-3 text-success">
                      <FaCheckCircle />
                    </div>
                  ) : isOutForDelivery ? (
                    <div className="fs-3 text-info">
                      <FaTruck />
                    </div>
                  ) : (
                    <div className="fs-3 text-warning">
                      <FaSpinner className="fa-spin" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="fw-bold fs-5">{order.status || "Placed"}</div>
                  <div className="small text-muted">
                    {isDelivered
                      ? "Delivered on " +
                        formatDate(
                          order.deliveredAt ||
                            order.updatedAt ||
                            order.createdAt
                        )
                      : isOutForDelivery
                      ? "Out for delivery — expected today"
                      : "We are preparing your order"}
                  </div>
                </div>
              </div>

              <div className="mt-3 small text-muted">
                Order ID: <strong>{order.orderId || order._id}</strong> • Placed
                on {formatDate(order.createdAt)}
              </div>
              <div className="mt-1 small text-muted">
                Payment: {order.paymentMethod || "—"} • Total:{" "}
                <strong>₹ {order.amount || order.total}</strong>
              </div>

              <div className="mt-1 small text-muted">
                Discount:{" "}
                <strong>₹ {Number(discountAmount || 0).toFixed(2)}</strong> •
                GST ({gstPercent}%):{" "}
                <strong>₹ {Number(gstAmount || 0).toFixed(2)}</strong> •
                Shipping:{" "}
                <strong>₹ {Number(shippingCost || 0).toFixed(2)}</strong>
              </div>
            </div>

            <div className="text-end">
              <div className="small text-muted">Courier</div>
              <div className="fw-bold">{courier.name}</div>
              <div className="small text-muted">AWB / Tracking</div>
              <div className="d-flex align-items-center gap-2">
                <div className="fw-bold">{courier.awb || "—"}</div>
                <button
                  title="Copy tracking number"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => copyTracking(courier)}
                >
                  <FaCopy />
                </button>
              </div>

              <div className="mt-3 d-grid gap-2">
                <button
                  className="btn btn-outline-primary"
                  onClick={() => {
                    if (courier.name && courier.awb) {
                      window.open(
                        `https://www.google.com/search?q=${encodeURIComponent(
                          courier.name + " " + courier.awb
                        )}`,
                        "_blank"
                      );
                    } else {
                      alert("No tracking number available");
                    }
                  }}
                >
                  Track with courier
                </button>

                <button
                  className="btn btn-outline-secondary"
                  onClick={() => navigate("/my-orders")}
                >
                  View Order
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="card p-3 mb-3">
          <h6 className="mb-3">Shipment Timeline</h6>
          <div style={{ maxHeight: 420, overflow: "auto", paddingRight: 8 }}>
            <ul className="list-unstyled m-0">
              {timeline.map((ev, idx) => (
                <li key={idx} className="d-flex mb-3">
                  <div style={{ width: 56, textAlign: "center" }}>
                    <div
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 12,
                        background: idx === 0 ? "#0d6efd" : "#6c757d",
                        margin: "6px auto",
                      }}
                    />
                    {idx < timeline.length - 1 && (
                      <div
                        style={{
                          width: 2,
                          height: 40,
                          background: "#e9ecef",
                          margin: "4px auto",
                        }}
                      />
                    )}
                  </div>
                  <div className="flex-grow-1 ps-2">
                    <div className="fw-bold">{ev.label}</div>
                    <div className="small text-muted">{ev.location || ""}</div>
                    <div className="small text-muted">
                      {formatDate(ev.time)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="card p-3">
          <h6 className="mb-3">Delivery details & actions</h6>
          <div className="small text-muted mb-2">
            Recipient: <strong>{order.shipping?.fullName || "—"}</strong>
          </div>
          <div className="small text-muted mb-2">
            Address: {order.shipping?.addressLine1 || ""}{" "}
            {order.shipping?.addressLine2 || ""}, {order.shipping?.city || ""}{" "}
            {order.shipping?.state || ""} — {order.shipping?.pincode || ""}
          </div>

          <div className="d-flex gap-2 mt-3">
            <button
              className="btn btn-outline-primary"
              onClick={() => window.open("tel:+919843515552")}
            >
              <FaPhoneAlt className="me-2" /> Contact Support
            </button>

            <button
              className="btn btn-outline-success"
              onClick={() => {
                const storedCart = (order.items || []).map((it) => ({
                  id: it.id || it.productId || it._id,
                  name: it.name,
                  price: it.price,
                  quantity: it.quantity || it.qty || 1,
                  image: it.image,
                }));
                localStorage.setItem(
                  "cart_reorder",
                  JSON.stringify(storedCart)
                );
                navigate("/cart");
              }}
            >
              Reorder
            </button>

            <button
              className="btn btn-outline-secondary"
              onClick={() => downloadInvoicePDF(order)}
              disabled={generatingPdf}
            >
              <FaDownload className="me-1" />{" "}
              {generatingPdf ? "Generating..." : "Download Invoice (PDF)"}
            </button>
          </div>
        </div>

        <div className="card p-3 mt-3">
          <h6 className="mb-3">Package items</h6>
          <div>
            {(order.items || []).map((it, idx) => (
              <div key={idx} className="d-flex align-items-center mb-2">
                <div className="flex-grow-1">
                  <div className="fw-bold small">{it.name}</div>
                  <div className="small text-muted">
                    Qty: {it.quantity || it.qty || 1} • ₹{" "}
                    {it.price || it.unitPrice}
                  </div>
                </div>
                <div className="small">
                  ₹{" "}
                  {(
                    Number(it.price || it.unitPrice || 0) *
                      Number(it.quantity || it.qty || 1) || 0
                  ).toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

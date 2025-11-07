// client/src/MyOrdersPage.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { FaDownload, FaInfoCircle, FaRedo, FaSearch } from "react-icons/fa";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useCart } from "./CartContext";

/**
 * MyOrdersPage (fixed)
 *
 * - Computes totals reliably (subtotal / discount / shipping / GST / total)
 * - Shows computed totals in list + details modal
 * - Invoice generator (html2pdf) uses the same computed totals
 */

const STORAGE_KEY = "orders";

function loadOrders() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveOrders(arr) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore
  }
}

export default function MyOrdersPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { addToCart } = useCart() ?? { addToCart: () => {} };

  const [orders, setOrders] = useState(() => loadOrders());
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [generatingPdf, setGeneratingPdf] = useState(false);

  // Accept incoming order from navigate state (checkout)
  useEffect(() => {
    if (
      location &&
      location.state &&
      (location.state.orderId || location.state._id)
    ) {
      const incoming = location.state;
      const normalized = {
        ...incoming,
        orderId: incoming.orderId || incoming._id || `ORD-${Date.now()}`,
        createdAt: incoming.createdAt || new Date().toISOString(),
        items: incoming.items || incoming.cartItems || [],
        status: incoming.status || "Placed",
      };

      setOrders((prev) => {
        const exists = prev.some((o) => o.orderId === normalized.orderId);
        const next = exists
          ? prev.map((o) =>
              o.orderId === normalized.orderId ? { ...o, ...normalized } : o
            )
          : [normalized, ...prev];
        saveOrders(next);
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.state?.orderId, location?.state?._id]);

  // search + filter
  const filtered = useMemo(() => {
    let list = [...orders];
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((o) => {
        return (
          (o.orderId && String(o.orderId).toLowerCase().includes(q)) ||
          (o.shipping &&
            o.shipping.fullName &&
            o.shipping.fullName.toLowerCase().includes(q)) ||
          (o.items &&
            o.items.some((it) => (it.name || "").toLowerCase().includes(q))) ||
          String(o.amount || "")
            .toLowerCase()
            .includes(q)
        );
      });
    }
    if (statusFilter !== "All") {
      list = list.filter((o) => (o.status || "Placed") === statusFilter);
    }
    list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return list;
  }, [orders, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  // helpers
  const formatDate = (iso) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return iso;
    }
  };

  const parseNumber = (v) => {
    if (v == null) return 0;
    if (typeof v === "number") return v;
    const cleaned = String(v).replace(/[^0-9.\-]/g, "");
    const n = parseFloat(cleaned);
    return isNaN(n) ? 0 : n;
  };

  const formatCurrency = (n) => {
    const num = parseNumber(n);
    return `Rs ${num.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  // centralized totals computation used everywhere
  function computeTotals(order) {
    const items = order?.items || [];
    const subtotal = items.reduce((s, it) => {
      return s + parseNumber(it.price) * parseNumber(it.quantity || 1);
    }, 0);

    const discount = parseNumber(order?.discount ?? order?.discountAmount ?? 0);

    const shipping =
      parseNumber(order?.shipping?.shippingCost) ||
      parseNumber(order?.shippingCost) ||
      parseNumber(order?.shipping_cost) ||
      0;

    const gstPercent = parseNumber(
      order?.gstPercent ?? order?.taxPercent ?? 18
    );

    // prefer explicit gst/tax amount if provided
    const providedTax = order?.gstAmount ?? order?.taxAmount ?? order?.tax;
    const gstAmount =
      typeof providedTax !== "undefined" && providedTax !== null
        ? parseNumber(providedTax)
        : Math.round(
            ((Math.max(0, subtotal - discount) * gstPercent) / 100) * 100
          ) / 100;

    const total =
      Math.round((subtotal - discount + shipping + gstAmount) * 100) / 100;

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discount * 100) / 100,
      shipping: Math.round(shipping * 100) / 100,
      gstPercent: Math.round(gstPercent * 100) / 100,
      gstAmount: Math.round(gstAmount * 100) / 100,
      total: Math.round(total * 100) / 100,
      taxable: Math.round(Math.max(0, subtotal - discount) * 100) / 100,
    };
  }

  // html2pdf loader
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

  // Improved invoice generator using same totals
  async function downloadInvoice(orderToUse) {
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

    const totals = computeTotals(orderToUse);

    const escapeHTML = (s) =>
      s === null || typeof s === "undefined"
        ? ""
        : String(s)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");

    // invoice meta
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

    // build HTML container (A4-ish)
    const container = document.createElement("div");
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

    // items rows
    const items = orderToUse.items || [];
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
            <div style="font-size:18px; font-weight:800; color:#b83b2f;">Total ₹ ${totals.total.toFixed(
              2
            )}</div>
            <div style="margin-top:10px; font-size:12px; color:#555;">
              <div>Invoice Date: <strong>${invoiceDate}</strong></div>
              <div>Invoice No: <strong>${invoiceNumber}</strong></div>
            </div>
          </div>
        </div>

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
            <div style="margin-top:8px; font-weight:700; color:#333;">Shipping Charge: ₹ ${totals.shipping.toFixed(
              2
            )}</div>
          </div>
        </div>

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

        <div style="display:flex; justify-content:flex-end; margin-top:8px;">
          <div style="width:360px; border-radius:6px; border:1px solid #eee; padding:14px; background:#fafafa;">
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Subtotal</div>
              <div style="font-weight:700;">₹ ${totals.subtotal.toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Discount</div>
              <div style="font-weight:700;">- ₹ ${totals.discount.toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">Shipping</div>
              <div style="font-weight:700;">₹ ${totals.shipping.toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
              <div style="color:#666;">GST (${totals.gstPercent}%)</div>
              <div style="font-weight:700;">₹ ${totals.gstAmount.toFixed(
                2
              )}</div>
            </div>
            <div style="display:flex; justify-content:space-between; font-weight:800; border-top:1px dashed #e6e6e6; padding-top:10px; margin-top:8px;">
              <div>Total (incl. GST ${totals.gstPercent}%)</div>
              <div>₹ ${totals.total.toFixed(2)}</div>
            </div>
          </div>
        </div>

        <div style="margin-top:20px; display:flex; justify-content:space-between; align-items:center;">
          <div style="color:#666; font-size:12px;">
            <div><strong>Taxable amount</strong></div>
            <div style="margin-top:6px;">₹ ${totals.taxable.toFixed(2)}</div>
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

  const handleReorder = (order) => {
    if (!order.items || order.items.length === 0)
      return alert("No items to reorder.");
    order.items.forEach((it) => {
      addToCart && addToCart({ ...it, quantity: it.quantity || 1 });
    });
    navigate("/cart");
  };

  const clearAllOrders = () => {
    if (!window.confirm("Clear all saved orders? This cannot be undone."))
      return;
    saveOrders([]);
    setOrders([]);
  };

  useEffect(() => {
    saveOrders(orders);
  }, [orders]);

  return (
    <div
      style={{ minHeight: "100vh", background: "#f6f8fb", paddingBottom: 60 }}
    >
      <div className="bg-white shadow-sm py-3 mb-4">
        <div className="container d-flex justify-content-between align-items-center">
          <h4 className="m-0 fw-bold">📦 My Orders</h4>
          <div>
            <Link to="/dashboard" className="btn btn-outline-secondary me-2">
              Back
            </Link>
            <button className="btn btn-outline-danger" onClick={clearAllOrders}>
              Clear All
            </button>
          </div>
        </div>
      </div>

      <div className="container">
        {/* Controls */}
        <div className="card mb-3 p-3">
          <div className="row g-2 align-items-center">
            <div className="col-md-5">
              <div className="input-group">
                <span className="input-group-text bg-white">
                  <FaSearch />
                </span>
                <input
                  className="form-control"
                  placeholder="Search order id, name, product..."
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
            <div className="col-md-3">
              <select
                className="form-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="All">All status</option>
                <option value="Placed">Placed</option>
                <option value="Processing">Processing</option>
                <option value="Shipped">Shipped</option>
                <option value="Out for delivery">Out for delivery</option>
                <option value="Delivered">Delivered</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
            <div className="col-md-4 text-end">
              <small className="text-muted">
                Showing {filtered.length} orders
              </small>
            </div>
          </div>
        </div>

        {/* List */}
        <div className="row g-3">
          {pageItems.length === 0 && (
            <div className="col-12">
              <div className="card p-4 text-center text-muted">
                No orders found. Place an order and it will appear here.
                <div className="mt-3">
                  <Link to="/dashboard" className="btn btn-primary">
                    Shop now
                  </Link>
                </div>
              </div>
            </div>
          )}

          {pageItems.map((order) => {
            const totals = computeTotals(order);
            // prefer server-sent order.amount if it's non-zero; otherwise show computed total
            const displayAmount =
              parseNumber(order.amount) > 0 ? order.amount : totals.total;
            return (
              <div className="col-12" key={order.orderId || order._id}>
                <div className="card p-3 shadow-sm">
                  <div className="d-flex align-items-start">
                    <div className="flex-grow-1">
                      <div className="d-flex justify-content-between align-items-start">
                        <div>
                          <div className="fw-bold">
                            {order.orderId || order._id}{" "}
                            <small className="text-muted">
                              • {formatDate(order.createdAt)}
                            </small>
                          </div>
                          <div className="small text-muted">
                            Amount: {formatCurrency(displayAmount)} • Payment:{" "}
                            {order.paymentMethod || "—"}
                          </div>
                        </div>

                        <div className="text-end">
                          <div
                            className={`badge ${
                              order.status === "Delivered"
                                ? "bg-success"
                                : order.status === "Shipped" ||
                                  order.status === "Out for delivery"
                                ? "bg-info text-dark"
                                : "bg-warning text-dark"
                            }`}
                          >
                            {order.status || "Placed"}
                          </div>
                          <div className="small text-muted mt-2">
                            {order.trackingId
                              ? `Tracking: ${order.trackingId}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <div className="d-flex gap-2 mt-3">
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => setSelected(order)}
                        >
                          <FaInfoCircle className="me-1" />
                          Details
                        </button>
                        <button
                          className="btn btn-sm btn-outline-success"
                          onClick={() => handleReorder(order)}
                        >
                          <FaRedo className="me-1" />
                          Reorder
                        </button>
                        <button
                          className="btn btn-sm btn-outline-secondary"
                          onClick={() => downloadInvoice(order)}
                        >
                          <FaDownload className="me-1" />
                          Invoice
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination */}
        {filtered.length > pageSize && (
          <div className="d-flex justify-content-between align-items-center mt-4">
            <div className="small text-muted">
              Page {page} of {totalPages}
            </div>
            <div>
              <button
                className="btn btn-sm btn-outline-secondary me-2"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Prev
              </button>
              <button
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Details modal */}
      {selected && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{ zIndex: 2200 }}
        >
          <div
            className="bg-dark position-absolute w-100 h-100"
            style={{ opacity: 0.5 }}
            onClick={() => setSelected(null)}
          />
          <div
            className="card p-4 shadow"
            style={{
              width: 920,
              maxHeight: "90vh",
              overflow: "auto",
              zIndex: 2250,
            }}
          >
            <div className="d-flex justify-content-between align-items-start">
              <div>
                <h5 className="fw-bold mb-1">
                  {selected.orderId || selected._id}
                </h5>
                <div className="small text-muted">
                  {formatDate(selected.createdAt)} • Status:{" "}
                  <strong>{selected.status}</strong>
                </div>
              </div>
              <div>
                <button
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>
            </div>

            <hr />

            <div className="row g-3">
              <div className="col-md-7">
                <h6>Items</h6>
                {selected.items && selected.items.length > 0 ? (
                  selected.items.map((it) => (
                    <div
                      key={it.id || it._id || Math.random()}
                      className="d-flex align-items-center mb-2"
                    >
                      <div>
                        <div className="fw-bold small">{it.name}</div>
                        <div className="small text-muted">
                          Qty: {it.quantity} • {formatCurrency(it.price)}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-muted small">No items recorded</div>
                )}

                <hr />
                <h6>Shipping</h6>
                {selected.shipping ? (
                  <div className="small text-muted">
                    <div>
                      <strong>{selected.shipping.fullName}</strong>
                    </div>
                    <div>
                      {selected.shipping.addressLine1}{" "}
                      {selected.shipping.addressLine2}
                    </div>
                    <div>
                      {selected.shipping.city}, {selected.shipping.state} —{" "}
                      {selected.shipping.pincode}
                    </div>
                    <div>Phone: {selected.shipping.phone}</div>
                  </div>
                ) : (
                  <div className="text-muted small">No shipping info</div>
                )}
              </div>

              <div className="col-md-5">
                <h6>Order Summary</h6>
                {(() => {
                  const t = computeTotals(selected);
                  return (
                    <>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Subtotal</div>
                        <div>{formatCurrency(t.subtotal)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Shipping</div>
                        <div>{formatCurrency(t.shipping)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">Discount</div>
                        <div>{formatCurrency(t.discount)}</div>
                      </div>
                      <div className="d-flex justify-content-between">
                        <div className="small text-muted">
                          GST ({t.gstPercent}%)
                        </div>
                        <div>{formatCurrency(t.gstAmount)}</div>
                      </div>
                      <hr />
                      <div className="d-flex justify-content-between fw-bold fs-5">
                        <div>Total</div>
                        <div>{formatCurrency(t.total)}</div>
                      </div>
                    </>
                  );
                })()}

                <hr />

                <div>
                  <div className="small text-muted mb-2">
                    Payment: {selected.paymentMethod || "—"}
                  </div>
                  {selected.screenshotUrl && (
                    <>
                      <div className="small text-muted mb-1">
                        Payment screenshot (uploaded)
                      </div>
                      <img
                        src={selected.screenshotUrl}
                        alt="payment-screenshot"
                        style={{ width: "100%", borderRadius: 6 }}
                      />
                    </>
                  )}
                </div>

                <div className="mt-3 d-grid gap-2">
                  <button
                    className="btn btn-outline-secondary"
                    onClick={() => downloadInvoice(selected)}
                    disabled={generatingPdf}
                  >
                    <FaDownload className="me-2" />{" "}
                    {generatingPdf ? "Generating..." : "Download invoice"}
                  </button>
                  <button
                    className="btn btn-success"
                    onClick={() => {
                      handleReorder(selected);
                      setSelected(null);
                    }}
                  >
                    Reorder
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

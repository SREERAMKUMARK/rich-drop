// client/src/CheckoutPage.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useMemo, useState } from "react";
import { FaCheckCircle, FaLock, FaTimes } from "react-icons/fa";
import { useNavigate } from "react-router-dom";
import { useCart } from "./CartContext";
import api from "./api";
import socket, { joinUserRoom, safeEmit } from "./socket";

/* helpers for local orders storage (single declaration) */
const ORDERS_STORAGE_KEY = "orders";
function loadOrders() {
  try {
    const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}
function saveOrders(arr) {
  try {
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(arr));
  } catch {}
}

/* upload payment screenshot helper */
async function createPaymentOnServer({
  orderId,
  amount,
  file,
  method = "upi",
}) {
  const form = new FormData();
  form.append("orderId", orderId);
  form.append("amount", String(amount || 0));
  form.append("method", method);
  if (file) form.append("screenshot", file, file.name);
  const res = await api.post("/api/payments", form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 20000,
  });
  return res.data;
}

/* small debounce util */
function debounce(fn, wait = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/* Currency formatting (INR) */
function fmt(n) {
  if (typeof n !== "number") n = Number(n || 0);
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/* Checkout summary helper */
const GST_PERCENT = 18;
function getCheckoutSummary({
  cart = [],
  promoApplied = null,
  shippingMethod = "standard",
}) {
  const subtotal = cart.reduce(
    (s, it) => s + (Number(it.quantity) || 1) * (Number(it.price) || 0),
    0
  );
  const shipping = shippingMethod === "express" ? 150 : 0;
  const discount = promoApplied === "SAVE10" ? Math.round(subtotal * 0.1) : 0;
  const taxable = Math.max(0, subtotal - discount);
  const gstAmount = Math.round((taxable * GST_PERCENT) / 100);
  const totalInclGst = Math.round(taxable + gstAmount + shipping);
  return {
    subtotal,
    discount,
    shipping,
    gstPercent: GST_PERCENT,
    gstAmount,
    totalInclGst,
  };
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const {
    cart = [],
    totalItems = cart.reduce((s, it) => s + (Number(it.quantity) || 1), 0),
    totalPrice = cart.reduce(
      (s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0),
      0
    ),
    clearCart,
  } = useCart() ?? {};

  // shipping form state
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine1, setAddressLine1] = useState("");
  const [addressLine2, setAddressLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [pincode, setPincode] = useState("");
  const [email, setEmail] = useState("");

  const [shippingMethod, setShippingMethod] = useState("standard");
  // 'upi' or 'cod'
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [promo, setPromo] = useState("");
  const [promoApplied, setPromoApplied] = useState(null);

  // screenshot upload
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotPreview, setScreenshotPreview] = useState(null);
  const [screenshotError, setScreenshotError] = useState("");

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  // compute summary
  const summary = useMemo(
    () =>
      getCheckoutSummary({
        cart,
        promoApplied,
        shippingMethod,
      }),
    [cart, promoApplied, shippingMethod]
  );

  const {
    subtotal,
    discount,
    shipping: shippingCost,
    gstPercent,
    gstAmount,
    totalInclGst,
  } = summary;

  const validate = () => {
    const err = {};
    if (!fullName.trim()) err.fullName = "Full name is required";
    if (!phone.trim() || phone.trim().length < 6)
      err.phone = "Enter a valid phone";
    if (!addressLine1.trim()) err.addressLine1 = "Address is required";
    if (!city.trim()) err.city = "City required";
    if (!state.trim()) err.state = "State required";
    if (!pincode.trim()) err.pincode = "Pincode required";

    // screenshot required only for UPI
    if (paymentMethod === "upi" && !screenshotFile)
      err.screenshot = "Please upload UPI payment screenshot to proceed";

    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const applyPromo = () => {
    if (!promo) return;
    if (promo.trim().toUpperCase() === "SAVE10") setPromoApplied("SAVE10");
    else setPromoApplied("INVALID");
  };

  const handleScreenshotSelect = (file) => {
    setScreenshotError("");
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp"];
    if (!allowed.includes(file.type)) {
      setScreenshotError("Only PNG/JPG/WebP images are allowed");
      return;
    }
    const maxSizeMB = 5;
    if (file.size > maxSizeMB * 1024 * 1024) {
      setScreenshotError(`File too large — max ${maxSizeMB} MB`);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setScreenshotPreview(e.target.result);
      setScreenshotFile(file);
    };
    reader.readAsDataURL(file);
  };

  const removeScreenshot = () => {
    setScreenshotFile(null);
    setScreenshotPreview(null);
    setScreenshotError("");
  };

  // --- shipping draft sync ---
  const DRAFT_KEY = (id) => `shipping_draft:${id ?? "LOCAL"}`;

  // Save draft locally (always)
  const saveLocalDraft = (orderIdForDraft = null) => {
    const draft = {
      fullName,
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      pincode,
      email,
      timestamp: Date.now(),
    };
    try {
      localStorage.setItem(DRAFT_KEY(orderIdForDraft), JSON.stringify(draft));
    } catch {}
  };

  // Send draft to server only when orderId is present (server requires orderId to persist)
  const sendShippingDraft = async (orderIdForDraft = null) => {
    const draft = {
      fullName,
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      pincode,
      email,
      timestamp: Date.now(),
    };

    // Always save locally
    try {
      localStorage.setItem(DRAFT_KEY(orderIdForDraft), JSON.stringify(draft));
    } catch {}

    // Only emit when we have a valid orderId (server-side handler requires it)
    if (!orderIdForDraft) return;
    try {
      safeEmit &&
        safeEmit("shipping:draft", { orderId: orderIdForDraft, draft });
    } catch {}
  };

  // debounced local-save (used while editing before order is created)
  const debouncedSaveLocalDraft = useMemo(
    () => debounce(() => saveLocalDraft(null), 450),
    [fullName, phone, addressLine1, addressLine2, city, state, pincode, email]
  );

  // effect: call debounced local save whenever shipping inputs change
  useEffect(() => {
    debouncedSaveLocalDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    fullName,
    phone,
    addressLine1,
    addressLine2,
    city,
    state,
    pincode,
    email,
  ]);

  // load any saved LOCAL draft on mount and populate form
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY(null));
      if (raw) {
        const d = JSON.parse(raw);
        if (d) {
          // only set fields if empty so we don't clobber user typing
          if (!fullName && d.fullName) setFullName(d.fullName);
          if (!phone && d.phone) setPhone(d.phone);
          if (!addressLine1 && d.addressLine1) setAddressLine1(d.addressLine1);
          if (!addressLine2 && d.addressLine2) setAddressLine2(d.addressLine2);
          if (!city && d.city) setCity(d.city);
          if (!state && d.state) setState(d.state);
          if (!pincode && d.pincode) setPincode(d.pincode);
          if (!email && d.email) setEmail(d.email);
        }
      }
    } catch (e) {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // place order
  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!validate()) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setLoading(true);
    try {
      const orderPayload = {
        // numeric canonical amount is total including GST
        amount: totalInclGst,
        gstPercent,
        gstAmount,
        subtotal,
        discount,
        paymentMethod,
        shippingCost,
        items: cart.map((it) => ({
          id: it.id,
          name: it.name,
          price: Number(it.price),
          quantity: Number(it.quantity) || 1,
          image: it.image,
        })),
        shipping: {
          fullName,
          phone,
          addressLine1,
          addressLine2,
          city,
          state,
          pincode,
          email,
        },
        createdAt: new Date().toISOString(),
        status: paymentMethod === "cod" ? "Placed (COD)" : "Placed",
      };

      try {
        const res = await api.post("/api/orders", orderPayload, {
          timeout: 10000,
        });

        // Use server response where possible, but ensure we keep shipping in the emitted payload
        const created = res?.data || orderPayload;
        const serverOrderId = created._id || created.orderId || created.id;

        // join order room (so server can forward shipping:draft)
        try {
          if (serverOrderId) {
            joinUserRoom(serverOrderId);
            // Send the current draft to server (persist + emit)
            await sendShippingDraft(serverOrderId);
          }
        } catch (e) {}

        // upload screenshot payment only for UPI, but create payment record for COD too
        let paymentResult = null;
        if (paymentMethod === "upi" && screenshotFile) {
          try {
            paymentResult = await createPaymentOnServer({
              orderId: serverOrderId || created.orderId || created._id,
              amount: totalInclGst,
              file: screenshotFile,
              method: "upi",
            });
          } catch (payErr) {
            console.warn("Payment creation failed:", payErr?.message || payErr);
            alert(
              "Order created but uploading the payment screenshot failed. The order was placed — you may need to re-upload screenshot later or contact support."
            );
          }
        } else if (paymentMethod === "cod") {
          // best-effort: create a payment record for COD so admin UI can show it
          try {
            paymentResult = await createPaymentOnServer({
              orderId: serverOrderId || created.orderId || created._id,
              amount: totalInclGst,
              file: null,
              method: "cod",
            });
          } catch (payErr) {
            // Not fatal: order is placed, but admin may not see a payment entry until backend supports it
            console.warn(
              "COD payment record creation failed:",
              payErr?.message || payErr
            );
          }
        }

        // emit order created (best-effort)
        try {
          // Merge server response with client-side shipping to ensure admins get shipping details
          const mergedForEmit = {
            ...(created || {}),
            shipping: orderPayload.shipping || created.shipping || null,
          };

          if (socket && socket.connected) {
            socket.emit("order:created", mergedForEmit);
            // also emit a secondary event some admin clients might listen for
            socket.emit("order:new", mergedForEmit);
          } else {
            socket.connect();
            socket.once("connect", () => {
              socket.emit("order:created", mergedForEmit);
              socket.emit("order:new", mergedForEmit);
            });
          }
        } catch {}

        if (typeof clearCart === "function") clearCart();

        navigate("/order-confirmation", {
          state: {
            order: created,
            orderId:
              serverOrderId || created.orderId || created._id || created.id,
            amount: created.amount || totalInclGst,
            payment: paymentResult
              ? paymentResult.payment || paymentResult
              : null,
          },
        });

        setLoading(false);
        return;
      } catch (err) {
        console.warn(
          "Order POST failed, falling back to localStorage:",
          err?.message || err
        );
      }

      // fallback local creation
      const localOrder = {
        orderId: `LOCAL-${Date.now()}`,
        amount: totalInclGst,
        paymentMethod,
        screenshotUrl: screenshotPreview || null,
        discount,
        shippingCost,
        gstPercent,
        gstAmount,
        subtotal,
        items: cart.map((it) => ({
          id: it.id,
          name: it.name,
          price: Number(it.price),
          quantity: Number(it.quantity) || 1,
          image: it.image,
        })),
        shipping: {
          fullName,
          phone,
          addressLine1,
          addressLine2,
          city,
          state,
          pincode,
          email,
        },
        createdAt: new Date().toISOString(),
        status:
          paymentMethod === "cod" ? "Placed (local, COD)" : "Placed (local)",
      };

      const existing = loadOrders();
      const next = [localOrder, ...existing];
      saveOrders(next);

      try {
        localStorage.setItem(
          DRAFT_KEY(localOrder.orderId),
          JSON.stringify({
            fullName,
            phone,
            addressLine1,
            addressLine2,
            city,
            state,
            pincode,
            email,
            timestamp: Date.now(),
          })
        );
      } catch {}

      // Emit a local-created event so admin clients that listen to socket events might show it realtime.
      try {
        if (socket && socket.connected) {
          socket.emit("order:created", localOrder);
          socket.emit("order:new", localOrder);
        }
      } catch (e) {}

      if (typeof clearCart === "function") clearCart();
      navigate("/order-confirmation", {
        state: {
          order: localOrder,
          orderId: localOrder.orderId,
          amount: localOrder.amount,
        },
      });
    } catch (err) {
      console.error("Checkout error", err);
      alert("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  };

  if (!cart || cart.length === 0) {
    return (
      <div className="container py-5 text-center">
        <h4>Your cart is empty</h4>
        <p>Add products then come back here to checkout.</p>
      </div>
    );
  }

  const UPI_QR_IMAGE = "/my-qr.png";

  return (
    <div className="container py-4" style={{ maxWidth: 1100 }}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h3 className="m-0">Checkout</h3>
        <div className="small text-muted">
          Secure checkout <FaLock className="ms-2 text-success" />
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-7">
          <form onSubmit={handlePlaceOrder}>
            <div className="card p-3 mb-3">
              <h6 className="mb-3">Shipping Details</h6>
              <div className="row g-2">
                <div className="col-12">
                  <input
                    className={`form-control ${
                      errors.fullName ? "is-invalid" : ""
                    }`}
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                  />
                  {errors.fullName && (
                    <div className="invalid-feedback">{errors.fullName}</div>
                  )}
                </div>

                <div className="col-12">
                  <input
                    className={`form-control ${
                      errors.phone ? "is-invalid" : ""
                    }`}
                    placeholder="Phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                  />
                  {errors.phone && (
                    <div className="invalid-feedback">{errors.phone}</div>
                  )}
                </div>

                <div className="col-12">
                  <input
                    className={`form-control ${
                      errors.addressLine1 ? "is-invalid" : ""
                    }`}
                    placeholder="Address line 1"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                    autoComplete="address-line1"
                  />
                  {errors.addressLine1 && (
                    <div className="invalid-feedback">
                      {errors.addressLine1}
                    </div>
                  )}
                </div>

                <div className="col-12">
                  <input
                    className="form-control"
                    placeholder="Address line 2 (optional)"
                    value={addressLine2}
                    onChange={(e) => setAddressLine2(e.target.value)}
                    autoComplete="address-line2"
                  />
                </div>

                <div className="col-md-6">
                  <input
                    className={`form-control ${
                      errors.city ? "is-invalid" : ""
                    }`}
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    autoComplete="address-level2"
                  />
                  {errors.city && (
                    <div className="invalid-feedback">{errors.city}</div>
                  )}
                </div>

                <div className="col-md-4">
                  <input
                    className={`form-control ${
                      errors.state ? "is-invalid" : ""
                    }`}
                    placeholder="State"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    autoComplete="address-level1"
                  />
                  {errors.state && (
                    <div className="invalid-feedback">{errors.state}</div>
                  )}
                </div>

                <div className="col-md-2">
                  <input
                    className={`form-control ${
                      errors.pincode ? "is-invalid" : ""
                    }`}
                    placeholder="Pincode"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    autoComplete="postal-code"
                  />
                  {errors.pincode && (
                    <div className="invalid-feedback">{errors.pincode}</div>
                  )}
                </div>

                <div className="col-12">
                  <input
                    className="form-control"
                    placeholder="Email (optional)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
              </div>
            </div>

            <div className="card p-3 mb-3">
              <h6 className="mb-3">Delivery & Shipping</h6>
              <div className="form-check">
                <input
                  id="shippingStandard"
                  name="shipping"
                  type="radio"
                  className="form-check-input"
                  checked={shippingMethod === "standard"}
                  onChange={() => setShippingMethod("standard")}
                />
                <label className="form-check-label" htmlFor="shippingStandard">
                  Standard Delivery — Free (3–7 business days)
                </label>
              </div>
              <div className="form-check">
                <input
                  id="shippingExpress"
                  name="shipping"
                  type="radio"
                  className="form-check-input"
                  checked={shippingMethod === "express"}
                  onChange={() => setShippingMethod("express")}
                />
                <label className="form-check-label" htmlFor="shippingExpress">
                  Express Delivery — ₹150 (1–2 business days)
                </label>
              </div>
            </div>

            <div className="card p-3 mb-3">
              <h6 className="mb-3">Payment Method</h6>
              <div className="row g-2">
                <div className="col-12">
                  <div className="form-check">
                    <input
                      id="pm_upi"
                      name="payment"
                      type="radio"
                      className="form-check-input"
                      checked={paymentMethod === "upi"}
                      onChange={() => setPaymentMethod("upi")}
                    />
                    <label className="form-check-label" htmlFor="pm_upi">
                      UPI — provide payment screenshot
                    </label>
                  </div>
                </div>

                <div className="col-12">
                  <div className="form-check">
                    <input
                      id="pm_cod"
                      name="payment"
                      type="radio"
                      className="form-check-input"
                      checked={paymentMethod === "cod"}
                      onChange={() => setPaymentMethod("cod")}
                    />
                    <label className="form-check-label" htmlFor="pm_cod">
                      Cash on Delivery (Pay on delivery)
                    </label>
                  </div>
                </div>
              </div>

              {paymentMethod === "upi" && (
                <div className="mt-3">
                  <div className="mb-2">
                    <strong>Scan QR with UPI app</strong>
                  </div>
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <img
                      src={UPI_QR_IMAGE}
                      alt="Scan this QR to pay via UPI"
                      style={{
                        width: 180,
                        height: 180,
                        objectFit: "cover",
                        borderRadius: 8,
                        border: "1px solid #e9ecef",
                        boxShadow: "0 4px 10px rgba(0,0,0,0.06)",
                      }}
                    />
                    <div>
                      <div className="small text-muted">
                        Merchant: <strong>merchant@upi</strong>
                      </div>
                      <div className="small text-muted">
                        Amount: <strong>₹ {fmt(totalInclGst)}</strong>
                      </div>
                      <div className="small mt-2 text-muted">
                        After paying, upload a screenshot of transaction below.
                      </div>
                    </div>
                  </div>

                  <div className="mb-2">
                    <label className="form-label">
                      Upload payment screenshot
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      className="form-control"
                      onChange={(e) =>
                        handleScreenshotSelect(e.target.files?.[0])
                      }
                    />
                    {screenshotError && (
                      <div className="text-danger small mt-1">
                        {screenshotError}
                      </div>
                    )}
                    {errors.screenshot && (
                      <div className="text-danger small mt-1">
                        {errors.screenshot}
                      </div>
                    )}
                  </div>

                  {screenshotPreview && (
                    <div className="position-relative d-inline-block mt-2">
                      <img
                        src={screenshotPreview}
                        alt="preview"
                        style={{
                          width: 160,
                          height: 160,
                          objectFit: "cover",
                          borderRadius: 8,
                          boxShadow: "0 3px 8px rgba(0,0,0,0.12)",
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-danger position-absolute"
                        style={{ top: -10, right: -10 }}
                        onClick={removeScreenshot}
                        aria-label="Remove screenshot"
                      >
                        <FaTimes />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === "cod" && (
                <div className="mt-3">
                  <div className="alert alert-info py-2">
                    You chose Cash on Delivery. Please keep exact change if
                    needed — no screenshot is required.
                  </div>
                </div>
              )}
            </div>

            <div className="card p-3 mb-3">
              <div className="d-flex gap-2 align-items-center">
                <input
                  className="form-control"
                  placeholder="Promo code (try: SAVE10)"
                  value={promo}
                  onChange={(e) => setPromo(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  onClick={applyPromo}
                >
                  Apply
                </button>
                {promoApplied === "SAVE10" && (
                  <div className="text-success ms-2">✓ 10% applied</div>
                )}
                {promoApplied === "INVALID" && (
                  <div className="text-danger ms-2">Invalid code</div>
                )}
              </div>
            </div>

            <div className="d-grid gap-2">
              <button
                type="submit"
                className="btn btn-lg btn-primary rounded-pill"
                disabled={loading}
              >
                {loading
                  ? "Placing order..."
                  : paymentMethod === "upi"
                  ? `Pay ₹ ${fmt(totalInclGst)}`
                  : `Place order — Cash on delivery`}
              </button>

              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => {
                  const draft = {
                    fullName,
                    phone,
                    addressLine1,
                    addressLine2,
                    city,
                    state,
                    pincode,
                    email,
                  };
                  localStorage.setItem("shippingDraft", JSON.stringify(draft));
                  alert("Saved shipping details locally");
                }}
              >
                Save shipping locally
              </button>
            </div>
          </form>
        </div>

        <div className="col-lg-5">
          <div className="card p-3 mb-3">
            <h6 className="mb-3">Order Summary</h6>
            <div className="small text-muted mb-2">Items ({totalItems})</div>
            <div style={{ maxHeight: 300, overflow: "auto" }}>
              {cart.map((it, idx) => {
                const key = it?.id ?? it?._id ?? `cart-${idx}`;
                return (
                  <div className="d-flex align-items-center mb-2" key={key}>
                    <div className="flex-grow-1">
                      <div className="fw-bold small">{it?.name}</div>
                      <div className="small text-muted">
                        ₹ {fmt(Number(it?.price))} × {it?.quantity || 1}
                      </div>
                    </div>
                    <div className="small fw-bold">
                      ₹ {fmt(Number(it?.price) * Number(it?.quantity || 1))}
                    </div>
                  </div>
                );
              })}
            </div>

            <hr />
            <div className="d-flex justify-content-between">
              <div className="small text-muted">Subtotal</div>
              <div>₹ {fmt(subtotal)}</div>
            </div>
            <div className="d-flex justify-content-between">
              <div className="small text-muted">Discount</div>
              <div>− ₹ {fmt(discount)}</div>
            </div>
            <div className="d-flex justify-content-between">
              <div className="small text-muted">Shipping</div>
              <div>₹ {fmt(shippingCost)}</div>
            </div>
            <div className="d-flex justify-content-between">
              <div className="small text-muted">GST ({gstPercent}%)</div>
              <div>₹ {fmt(gstAmount)}</div>
            </div>
            <hr />
            <div className="d-flex justify-content-between fw-bold fs-5">
              <div>Total (incl. GST {gstPercent}%)</div>
              <div>₹ {fmt(totalInclGst)}</div>
            </div>
            <div className="text-muted small mt-2">
              Secure payments powered by your chosen gateway
            </div>
            <div className="text-success small mt-2">
              <FaCheckCircle className="me-1" /> Trusted checkout experience
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

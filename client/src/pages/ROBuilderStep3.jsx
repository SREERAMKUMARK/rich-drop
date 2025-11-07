import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useBuilder } from "../BuilderContext";
import { useCart } from "../CartContext";
import socket, { ensureConnected } from "../socket";

const DRAFT_KEY = "ro_builder_draft";
const BASE_PRICE = 5999;
const GST_PERCENT = 18;

function formatCurrency(n) {
  if (typeof n !== "number") n = Number(n || 0);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function normalizeProduct(p, opts = {}) {
  return {
    _id: p._id || p.id,
    name: p.name || p.title || "Untitled",
    description: p.description || "",
    price: Number(p.price || p.mrp || 0),
    image: p.image || (Array.isArray(p.images) && p.images[0]) || null,
    raw: p,
    cacheBust: opts.cacheBust || null,
  };
}

function isStep3Category(p) {
  const catRaw = (
    (p.category || "") +
    " " +
    (p.tags || "") +
    " " +
    (p.slug || "")
  )
    .toString()
    .toLowerCase();
  return (
    catRaw.includes("builder-step-3") ||
    catRaw.includes("builder step 3") ||
    (p.category &&
      p.category.toString().toLowerCase().includes("ro builder — step 3")) ||
    (p.category &&
      p.category.toString().toLowerCase().includes("ro builder - step 3"))
  );
}

export default function ROBuilderStep3() {
  const navigate = useNavigate();
  const { selections = {}, setSelection, resetSelections } = useBuilder() || {};
  const { addToCart } = useCart() || {};
  const [adminStep3Products, setAdminStep3Products] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creatingOrder, setCreatingOrder] = useState(false);

  // Connect socket
  useEffect(() => {
    try {
      ensureConnected();
    } catch (e) {}
  }, []);

  // Load Step 3 products
  useEffect(() => {
    let mounted = true;
    async function loadStep3() {
      setLoading(true);
      try {
        let items = [];
        try {
          const adminRes = await api
            .get("/api/admin/products")
            .catch(() => null);
          if (adminRes && Array.isArray(adminRes.data) && adminRes.data.length)
            items = adminRes.data;
        } catch (e) {}

        if (!items.length) {
          try {
            const r = await api.get("/api/products", {
              params: { limit: 500 },
            });
            if (r && r.data)
              items = Array.isArray(r.data) ? r.data : r.data.items || [];
          } catch (e) {}
        }

        const filtered = (items || [])
          .filter(isStep3Category)
          .map((p) => normalizeProduct(p));

        if (mounted) setAdminStep3Products(filtered);
      } catch (err) {
        console.error("loadStep3 failed", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadStep3();

    // Realtime socket updates
    const handleAdminChange = (payload) => {
      try {
        if (!payload) return;
        const product = payload.product || payload;
        const action = payload.action || payload.type;
        if (!product) return;

        const inStep3 = isStep3Category(product);
        const normalized = normalizeProduct(product, { cacheBust: Date.now() });

        setAdminStep3Products((prev) => {
          if (!inStep3 || action === "removed" || action === "deleted") {
            return prev.filter((x) => String(x._id) !== String(normalized._id));
          }
          const found = prev.find(
            (x) => String(x._id) === String(normalized._id)
          );
          if (found) {
            return prev.map((x) =>
              String(x._id) === String(normalized._id) ? normalized : x
            );
          }
          return [normalized, ...prev];
        });
      } catch (e) {
        console.warn("handleAdminChange error", e);
      }
    };

    try {
      if (socket && socket.on) {
        socket.on("admin:product:changed", handleAdminChange);
        socket.on("product:updated", handleAdminChange);
      }
    } catch (e) {}

    return () => {
      mounted = false;
      try {
        if (socket && socket.off) {
          socket.off("admin:product:changed", handleAdminChange);
          socket.off("product:updated", handleAdminChange);
        }
      } catch (e) {}
    };
  }, []);

  const selectPump = (p) => {
    if (typeof setSelection === "function") {
      setSelection("pump", {
        id: p._id,
        name: p.name,
        description: p.description,
        price: p.price || 0,
        image: p.image,
        raw: p.raw,
      });
    }
  };

  const selectedPumpId = selections?.pump?.id;

  const customizationTotal = useMemo(() => {
    let sum = 0;
    Object.values(selections || {}).forEach(
      (s) => (sum += Number(s?.price || 0))
    );
    return sum;
  }, [selections]);

  const subtotal = BASE_PRICE + customizationTotal;
  const gstAmount = Math.round((subtotal * GST_PERCENT) / 100);
  const totalPrice = subtotal + gstAmount;

  const handleAddToCart = async () => {
    if (!selections.stages || !selections.pump) {
      return alert(
        "Please select base model and pump (and technology if required)."
      );
    }

    const configSummary = [
      {
        category: "Base",
        choice: selections.stages.name,
        price: selections.stages.price || 0,
      },
      {
        category: "Technology",
        choice: selections.technology?.name || "None",
        price: selections.technology?.price || 0,
      },
      {
        category: "Pump",
        choice: selections.pump.name,
        price: selections.pump.price || 0,
      },
    ];

    const product = {
      id: `custom-ro-${Date.now()}`,
      name: selections.stages?.name
        ? `Custom RO — ${selections.stages.name}`
        : "Custom RO",
      category: "Build Your RO",
      price: totalPrice,
      quantity: 1,
      description: "Custom-configured RO system",
      details: configSummary,
      image:
        selections.pump?.image ||
        selections.technology?.image ||
        selections.stages?.image ||
        "/images/ro-custom.png",
    };

    if (typeof addToCart === "function") {
      try {
        await addToCart(product);
        alert("Added to cart successfully!");
        navigate("/cart");
      } catch (err) {
        console.error("addToCart failed", err);
        alert("Failed to add to cart. Try again.");
      }
    } else {
      alert("Cart not available.");
    }
  };

  // 🚀 NEW createOrder — sends each selection as an individual item
  const createOrder = async () => {
    if (!selections.stages || !selections.pump)
      return alert("Please complete your selections.");

    const name = prompt("Your name:");
    if (!name) return alert("Name required");
    const phone = prompt("Phone number:");
    if (!phone) return alert("Phone required");
    const address = prompt("Address:");
    if (!address) return alert("Address required");

    setCreatingOrder(true);
    try {
      const items = [];

      if (selections.stages) {
        items.push({
          name: selections.stages.name || "Base Model",
          qty: 1,
          price: Number(selections.stages.price || 0),
          image: selections.stages.image,
          productId: selections.stages.id || selections.stages._id,
        });
      }

      if (selections.technology) {
        items.push({
          name: selections.technology.name || "Technology Add-on",
          qty: 1,
          price: Number(selections.technology.price || 0),
          image: selections.technology.image,
          productId: selections.technology.id || selections.technology._id,
        });
      }

      if (selections.pump) {
        items.push({
          name: selections.pump.name || "Pump",
          qty: 1,
          price: Number(selections.pump.price || 0),
          image: selections.pump.image,
          productId: selections.pump.id || selections.pump._id,
        });
      }

      const payload = {
        roConfig: { selections },
        items,
        subtotal,
        gstAmount,
        amount: totalPrice,
        shipping: { fullName: name, phone, addressLine1: address },
      };

      await api.post("/api/orders", payload);
      alert("Order placed successfully!");
      resetSelections?.();
      navigate("/my-orders");
    } catch (err) {
      console.error("createOrder failed", err);
      alert("Failed to create order. Try again.");
    } finally {
      setCreatingOrder(false);
    }
  };

  const goBack = () => navigate("/builder/step/2");

  return (
    <div className="bg-light min-vh-100">
      <header className="bg-primary text-white text-center py-4 mb-4">
        <h2 className="fw-bold mb-1">Build Your RO — Step 3</h2>
        <p className="mb-0 text-white-50">
          Select pump & accessories (admin-managed)
        </p>
      </header>

      <div className="container mb-5">
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-4">
              <div className="card-body">
                <h4 className="fw-bold mb-2">Pump Options</h4>
                <p className="text-muted mb-4">
                  Only admin items categorized as{" "}
                  <strong>RO Builder — Step 3</strong> appear here.
                </p>

                {loading ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" />
                  </div>
                ) : adminStep3Products.length === 0 ? (
                  <div className="text-muted">
                    No products available for builder-step-3.
                  </div>
                ) : (
                  <div className="row g-3">
                    {adminStep3Products.map((p) => {
                      const selected = String(selectedPumpId) === String(p._id);
                      const src = p.image
                        ? `${p.image}${p.cacheBust ? `?v=${p.cacheBust}` : ""}`
                        : "/placeholder.png";
                      return (
                        <div key={p._id} className="col-6 col-md-4 mb-2">
                          <div
                            className={`card h-100 border ${
                              selected
                                ? "border-primary bg-primary bg-opacity-10"
                                : "border-light"
                            }`}
                            style={{ cursor: "pointer" }}
                            onClick={() => selectPump(p)}
                          >
                            <div
                              style={{
                                height: 160,
                                overflow: "hidden",
                                display: "grid",
                                placeItems: "center",
                                background: "#f7f9fb",
                              }}
                            >
                              <img
                                src={src}
                                alt={p.name}
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                }}
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = "/placeholder.png";
                                }}
                              />
                            </div>
                            <div className="card-body p-3">
                              <h6 className="mb-1" style={{ fontSize: 14 }}>
                                {p.name}
                              </h6>
                              <div
                                className="small text-muted"
                                style={{ fontSize: 12 }}
                              >
                                {(p.description || "").slice(0, 80)}
                              </div>
                              <div className="d-flex justify-content-between align-items-center mt-3">
                                <div className="fw-bold text-primary">
                                  ₹ {formatCurrency(p.price || 0)}
                                </div>
                                <div className="small text-muted">
                                  {selected ? "Selected" : ""}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="d-flex justify-content-between">
              <button className="btn btn-outline-secondary" onClick={goBack}>
                Back (Step 2)
              </button>
              <button
                className="btn btn-success"
                onClick={createOrder}
                disabled={!selectedPumpId || creatingOrder}
              >
                {creatingOrder ? "Placing..." : "Place Order"}
              </button>
              <button
                className="btn btn-primary"
                onClick={handleAddToCart}
                disabled={!selectedPumpId}
              >
                Add to Cart
              </button>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card shadow-sm sticky-top" style={{ top: "1rem" }}>
              <div className="card-body">
                <h5 className="fw-bold mb-3">Summary</h5>
                <div className="border-bottom pb-2 mb-2">
                  <p className="text-muted mb-1 small">Base</p>
                  <p className="mb-0">
                    {selections?.stages?.name || (
                      <span className="text-secondary fst-italic">
                        Not selected
                      </span>
                    )}
                  </p>
                </div>
                <div className="border-bottom pb-2 mb-2">
                  <p className="text-muted mb-1 small">Technology</p>
                  <p className="mb-0">
                    {selections?.technology?.name || (
                      <span className="text-secondary fst-italic">
                        Not selected
                      </span>
                    )}
                  </p>
                </div>
                <div className="border-bottom pb-2 mb-2">
                  <p className="text-muted mb-1 small">Pump</p>
                  <p className="mb-0">
                    {selections?.pump?.name || (
                      <span className="text-secondary fst-italic">
                        Not selected
                      </span>
                    )}
                  </p>
                </div>
                <div className="border-top pt-3 small">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Base Price</span>
                    <span>₹{formatCurrency(BASE_PRICE)}</span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Customizations</span>
                    <span className="text-primary">
                      +₹{formatCurrency(customizationTotal)}
                    </span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">GST ({GST_PERCENT}%)</span>
                    <span>₹{formatCurrency(gstAmount)}</span>
                  </div>
                  <div className="d-flex justify-content-between fw-bold border-top pt-2">
                    <span>Total</span>
                    <span className="text-primary">
                      ₹{formatCurrency(totalPrice)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// client/src/pages/ROBuilder.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import makeUrl from "../utils/makeUrl"; // <-- normalize image URLs
import { useBuilder } from "../BuilderContext";
import { ensureConnected } from "../socket";

const DRAFT_KEY = "ro_builder_draft";
const BASE_PRICE = 5999;
const GST_PERCENT = 18;

function formatCurrency(n) {
  if (typeof n !== "number") n = Number(n || 0);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export default function ROBuilder() {
  const navigate = useNavigate();
  const builder = useBuilder?.() || {};
  const { setSelection } = builder || {};

  const [selections, setSelections] = useState({});
  const [domProducts, setDomProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingDomProducts, setLoadingDomProducts] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      ensureConnected();
    } catch {}
  }, []);

  // Load draft
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.selections) {
          setSelections(parsed.selections);
          if (typeof setSelection === "function" && parsed.selections.stages) {
            setSelection("stages", parsed.selections.stages);
          }
        }
      }
    } catch {}
  }, []);

  // Persist draft
  useEffect(() => {
    try {
      const payload = { selections, timestamp: Date.now() };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
    } catch {}
  }, [selections]);

  // ✅ Load only “Domestic RO System” admin-added products (not spares)
  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        setLoadingDomProducts(true);
        let items = [];

        // 1️⃣ Try admin endpoint first (use central api so baseURL is correct in prod)
        try {
          const adminRes = await api.get("/api/admin/products").catch(() => null);
          if (adminRes && Array.isArray(adminRes.data) && adminRes.data.length) {
            items = adminRes.data;
          }
        } catch (e) {
          // ignore and fallback
        }

        // 2️⃣ Fallback to public endpoint
        if (!items.length) {
          try {
            const r = await api.get("/api/products").catch(() => null);
            const raw = r?.data;
            items = Array.isArray(raw) ? raw : raw?.items || [];
          } catch (e) {
            // ignore, handled below
          }
        }

        if (!mounted) return;

        // ✅ Only include “Domestic RO System” (not Spares)
        const filtered = (items || []).filter((p) => {
          const cat = (p.category || "").toString().toLowerCase();
          const name = (p.name || p.title || "").toString().toLowerCase();
          const tags = (Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "")).toString().toLowerCase();

          const isDomesticSystem =
            cat.includes("domestic ro system") ||
            cat.includes("domestic-ro system") ||
            cat.includes("domesticro system") ||
            name.includes("domestic ro system") ||
            tags.includes("domestic ro system") ||
            // some DBs use "domestic-ro" slug style in category column
            cat.includes("domestic-ro") ||
            name.includes("domestic-ro") ||
            tags.includes("domestic-ro");

          const isSpare =
            cat.includes("spare") ||
            name.includes("spare") ||
            tags.includes("spare");

          return isDomesticSystem && !isSpare;
        });

        // Map products and normalize images using makeUrl()
        const mapped = filtered.map((p) => {
          const rawImage =
            p.image ||
            (Array.isArray(p.images) && p.images[0]) ||
            // if raw has images array as strings or objects, try to safely extract
            (p.raw && Array.isArray(p.raw.images) && p.raw.images[0]) ||
            null;

          const resolved = rawImage ? makeUrl(rawImage) : "/placeholder.png";

          return {
            _id: p._id || p.id,
            name: p.name || p.title,
            description: p.description || "",
            price: Number(p.price || p.mrp || 0),
            image: resolved,
            raw: p,
          };
        });

        setDomProducts(mapped);
      } catch (err) {
        console.error("load dom products failed", err);
        if (mounted) setError("Failed to load products.");
      } finally {
        if (mounted) {
          setLoading(false);
          setLoadingDomProducts(false);
        }
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [setSelection]);

  // Select base model
  const handleSelect = (model) => {
    const updated = { ...selections, stages: model };
    setSelections(updated);
    if (typeof setSelection === "function") {
      setSelection("stages", model);
    }
  };

  const goNext = () => {
    if (!selections.stages) {
      alert("Please select a base model first.");
      return;
    }
    navigate("/builder/step/2");
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary mb-3" />
        <p>Loading products…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-5 text-danger">
        <p>{error}</p>
      </div>
    );
  }

  const selected = selections.stages;
  const customizationTotal = selected?.price || 0;
  const subtotal = BASE_PRICE + customizationTotal;
  const gstAmount = Math.round((subtotal * GST_PERCENT) / 100);
  const totalPrice = subtotal + gstAmount;

  return (
    <div className="bg-light min-vh-100">
      <header className="bg-primary text-white text-center py-4 mb-4">
        <h2 className="fw-bold mb-1">Build Your RO</h2>
        <p className="mb-0 text-white-50">
          Customize every component to match your needs
        </p>
      </header>

      <div className="container mb-5">
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-4">
              <div className="card-body">
                <h4 className="fw-bold mb-2">Choose base model</h4>
                <p className="text-muted mb-4">
                  Select a <strong>Domestic RO System</strong> to start
                  customizing.
                </p>

                {loadingDomProducts ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" />
                  </div>
                ) : domProducts.length === 0 ? (
                  <div className="text-muted">
                    No Domestic RO System models found.
                  </div>
                ) : (
                  <div className="row g-3">
                    {domProducts.map((p) => {
                      const isSelected = selected?._id === p._id;
                      return (
                        <div key={p._id} className="col-6 col-md-4 mb-2">
                          <div
                            className={`card h-100 border ${
                              isSelected
                                ? "border-primary bg-primary bg-opacity-10"
                                : "border-light"
                            }`}
                            style={{ cursor: "pointer" }}
                            onClick={() => handleSelect(p)}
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
                                src={p.image || "/placeholder.png"}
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
                              <div className="fw-bold text-primary mt-2">
                                ₹ {formatCurrency(p.price)}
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

            <div className="d-flex" style={{ gap: 8 }}>
              <button className="btn btn-primary" onClick={goNext}>
                Next Step
              </button>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="card shadow-sm sticky-top" style={{ top: "1rem" }}>
              <div className="card-body">
                <h5 className="fw-bold mb-3">Configuration Summary</h5>

                <div className="border-bottom pb-2 mb-2">
                  <p className="text-muted mb-1 small">Base Model</p>
                  <p className="mb-0">
                    {selected ? (
                      selected.name
                    ) : (
                      <span className="text-secondary fst-italic">
                        Not selected
                      </span>
                    )}
                  </p>
                  {selected && (
                    <small className="text-primary">
                      {selected.price === 0
                        ? "—"
                        : `+₹${formatCurrency(selected.price)}`}
                    </small>
                  )}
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
                    <span>Total Price</span>
                    <span className="text-primary">
                      ₹{formatCurrency(totalPrice)}
                    </span>
                  </div>
                </div>

                {!selected && (
                  <p className="text-center text-muted small mt-3">
                    Select a base model to continue
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

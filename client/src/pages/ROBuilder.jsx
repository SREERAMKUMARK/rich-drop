// client/src/pages/ROBuilder.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import makeUrl from "../utils/makeUrl";
import { useBuilder } from "../BuilderContext";
import { ensureConnected } from "../socket";

const DRAFT_KEY = "ro_builder_draft";
const GST_PERCENT = 18;

/* small helper to try multiple fetches and return first non-empty result
   - tries admin endpoint and public products endpoint in parallel
   - gives up after timeoutMs and returns what it has (prefer adminRes -> publicRes)
*/
async function fetchProductsFast(timeoutMs = 6000) {
  const adminPromise = api.get("/api/admin/products").catch(() => null);
  const publicPromise = api.get("/api/products").catch(() => null);

  // race for whichever resolves first but also wait for others briefly up to timeout
  const race = Promise.race([adminPromise, publicPromise]);

  // create timeout promise
  const timeout = new Promise((resolve) =>
    setTimeout(() => resolve(null), timeoutMs)
  );

  // wait for first of race or timeout
  const first = await Promise.race([race, timeout]);

  // If first has usable data, prefer it; otherwise wait for the other
  if (first && first.data && Array.isArray(first.data) && first.data.length) {
    return first.data;
  }

  // otherwise await both completions but still respect timeout
  const [a, p] = await Promise.allSettled([adminPromise, publicPromise]);
  const adminRes = a.status === "fulfilled" ? a.value : null;
  const publicRes = p.status === "fulfilled" ? p.value : null;

  if (adminRes && Array.isArray(adminRes.data) && adminRes.data.length) {
    return adminRes.data;
  }
  if (publicRes) {
    const raw = publicRes.data;
    return Array.isArray(raw) ? raw : raw?.items || [];
  }

  // fallback empty
  return [];
}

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
      setLoadingDomProducts(true);
      setError(null);

      try {
        // Fetch fast using the helper above (parallel admin/public with timeout)
        const items = await fetchProductsFast(6000);

        if (!mounted) return;

        // Normalize and filter:
        const filtered = (items || []).filter((p) => {
          const cat = (p.category || "").toString().toLowerCase();
          const name = (p.name || p.title || "").toString().toLowerCase();
          const tags = (Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "")).toString().toLowerCase();

          const isDomesticSystem =
            cat.includes("domestic") && cat.includes("ro") ||
            name.includes("domestic ro") ||
            tags.includes("domestic ro");

          const isSpare =
            cat.includes("spare") || name.includes("spare") || tags.includes("spare");

          return isDomesticSystem && !isSpare;
        });

        // Map to small shape and normalize images via makeUrl (faster to render)
        const mapped = filtered.map((p) => {
          const rawImages = Array.isArray(p.images) ? p.images : p.image ? [p.image] : [];
          const image = rawImages.length ? makeUrl(rawImages[0]) : "/placeholder.png";
          return {
            _id: p._id || p.id,
            name: p.name || p.title,
            description: p.description || "",
            price: Number(p.price || p.mrp || 0),
            image,
            raw: p,
          };
        });

        // set state
        setDomProducts(mapped);
      } catch (err) {
        console.error("load dom products failed", err);
        if (mounted) setError("Failed to load products.");
        setDomProducts([]);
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

  // NOTE: base price removed per request.
  // Compute GST on customizations only (you can change this if you want GST on something else)
  const gstAmount = Math.round((customizationTotal * GST_PERCENT) / 100);
  const totalPrice = customizationTotal + gstAmount;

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

                {/* Removed Base Price row as requested */}

                <div className="border-top pt-3 small">
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Customizations</span>
                    <span className="text-primary">+₹{formatCurrency(customizationTotal)}</span>
                  </div>

                  <div className="d-flex justify-content-between">
                    <span className="text-muted">GST ({GST_PERCENT}%)</span>
                    <span>₹{formatCurrency(gstAmount)}</span>
                  </div>

                  <div className="d-flex justify-content-between fw-bold border-top pt-2">
                    <span>Total Price</span>
                    <span className="text-primary">₹{formatCurrency(totalPrice)}</span>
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

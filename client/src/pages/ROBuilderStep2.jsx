// client/src/pages/ROBuilderStep2.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useBuilder } from "../BuilderContext";
import socket, { ensureConnected } from "../socket";

const DRAFT_KEY = "ro_builder_draft";
const BASE_PRICE = 5999;
const GST_PERCENT = 18;

function formatCurrency(n) {
  if (typeof n !== "number") n = Number(n || 0);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function normalizeProduct(p, opts = {}) {
  const normalized = {
    _id: p._id || p.id,
    name: p.name || p.title || "Untitled",
    description: p.description || "",
    price: Number(p.price || p.mrp || 0),
    image: p.image || (Array.isArray(p.images) && p.images[0]) || null,
    raw: p,
    // optional cache bust timestamp to force image refresh when updated via socket
    cacheBust: opts.cacheBust || null,
  };
  return normalized;
}

/**
 * Strict Step-2 detector:
 * - Matches explicit step-2 markers (builder-step-2, builder step 2, "step 2", "ro builder — step 2")
 * - Does NOT match generic "ro builder" (that was causing Step-3 products to bleed in)
 */
function isStep2CategoryRaw(p) {
  const combined = (
    (p.category || "") +
    " " +
    (p.tags || "") +
    " " +
    (p.slug || "") +
    " " +
    (p.title || "") +
    " " +
    (p.name || "")
  )
    .toString()
    .toLowerCase();

  // quick helpers
  const hasBuilderStep2Slug = combined.includes("builder-step-2");
  const hasBuilderStep2Phrase = combined.includes("builder step 2");
  const hasStep2Word = /\b(step\s*2|step-2)\b/.test(combined); // matches "step 2", "step-2"
  const hasExactLabel =
    combined.includes("ro builder — step 2") ||
    combined.includes("ro builder - step 2") ||
    combined.includes("ro builder step 2");
  const categoryString = (p.category || "").toString().toLowerCase();

  // require an explicit "step 2" indicator (slug/phrase/label). Do NOT match generic "ro builder".
  return (
    hasBuilderStep2Slug ||
    hasBuilderStep2Phrase ||
    hasExactLabel ||
    hasStep2Word ||
    // also accept if category explicitly contains the standard admin label
    categoryString.includes("builder-step-2") ||
    categoryString.includes("step 2") ||
    categoryString.includes("ro builder — step 2") ||
    categoryString.includes("ro builder - step 2")
  );
}

export default function ROBuilderStep2() {
  const navigate = useNavigate();
  const builder = useBuilder() || {};
  const { selections = {}, setSelection } = builder;

  const [adminStep2Products, setAdminStep2Products] = useState([]);
  const [loadingAdminStep2, setLoadingAdminStep2] = useState(false);
  const [loading, setLoading] = useState(true);

  // Ensure socket connection
  useEffect(() => {
    try {
      ensureConnected();
    } catch (e) {}
  }, []);

  // Recover draft from localStorage if builder context is empty
  useEffect(() => {
    try {
      if (
        (!selections || !selections.stages) &&
        typeof window !== "undefined"
      ) {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.selections?.stages) {
            if (typeof setSelection === "function") {
              setSelection("stages", parsed.selections.stages);
            }
          }
        }
      }
    } catch (e) {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load admin products for step 2 (and attach realtime handlers)
  useEffect(() => {
    let mounted = true;
    setLoadingAdminStep2(true);

    async function loadAdminStep2() {
      try {
        let items = [];

        // 1) prefer admin endpoint
        try {
          const adminRes = await api
            .get("/api/admin/products")
            .catch(() => null);
          if (adminRes && Array.isArray(adminRes.data) && adminRes.data.length)
            items = adminRes.data;
        } catch (e) {}

        // 2) fallback to public endpoint
        if (!items.length) {
          try {
            const r = await api
              .get("/api/products", { params: { limit: 500 } })
              .catch(() => null);
            if (r && r.data)
              items = Array.isArray(r.data) ? r.data : r.data.items || [];
          } catch (e) {}
        }

        // 3) final fallback fetch all
        if (!items.length) {
          try {
            const allRes = await api.get("/api/products").catch(() => null);
            const all =
              allRes && allRes.data
                ? Array.isArray(allRes.data)
                  ? allRes.data
                  : allRes.data.items || []
                : [];
            items = all;
          } catch (e) {}
        }

        if (!mounted) return;

        const filtered = (items || [])
          .filter(isStep2CategoryRaw)
          .map((p) => normalizeProduct(p));
        if (mounted) setAdminStep2Products(filtered);
      } catch (err) {
        console.error("loadAdminStep2 failed", err);
      } finally {
        if (mounted) setLoadingAdminStep2(false);
        if (mounted) setLoading(false);
      }
    }

    loadAdminStep2();

    // socket handlers
    const handleAdminChange = (payload) => {
      try {
        if (!payload) return;
        // payload may be { action, product } or just product
        const product = payload.product || payload;
        const action = payload.action || payload.type || null;
        if (!product) return;

        const inStep2 = isStep2CategoryRaw(product);
        const normalized = normalizeProduct(product, { cacheBust: Date.now() });

        setAdminStep2Products((prev) => {
          // removed / deleted
          if (!inStep2 || action === "removed" || action === "deleted") {
            return prev.filter((x) => String(x._id) !== String(normalized._id));
          }

          // if exists -> update
          const found = prev.find(
            (x) => String(x._id) === String(normalized._id)
          );
          if (found) {
            return prev.map((x) =>
              String(x._id) === String(normalized._id) ? { ...normalized } : x
            );
          }

          // otherwise add to top
          return [normalized, ...prev];
        });
      } catch (e) {
        console.warn("handleAdminChange error", e);
      }
    };

    const onCreated = (p) => handleAdminChange({ action: "added", product: p });
    const onUpdated = (p) =>
      handleAdminChange({ action: "updated", product: p });
    const onDeleted = (p) =>
      handleAdminChange({ action: "removed", product: p });

    try {
      if (socket && socket.on) {
        socket.on("admin:product:changed", handleAdminChange);
        socket.on("product:created", onCreated);
        socket.on("product:updated", onUpdated);
        socket.on("product:deleted", onDeleted);
      }
    } catch (e) {
      console.warn("attach admin-step2 socket handlers failed", e);
    }

    return () => {
      mounted = false;
      try {
        if (socket && socket.off) {
          socket.off("admin:product:changed", handleAdminChange);
          socket.off("product:created", onCreated);
          socket.off("product:updated", onUpdated);
          socket.off("product:deleted", onDeleted);
        }
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // select technology (write to context or localStorage fallback)
  const selectTechnology = (product) => {
    if (typeof setSelection === "function") {
      setSelection("technology", {
        id: product._id,
        name: product.name,
        description: product.description,
        price: product.price || 0,
        image: product.image,
        raw: product.raw,
      });
    } else {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        const parsed = raw ? JSON.parse(raw) : { selections: {} };
        parsed.selections = parsed.selections || {};
        parsed.selections.technology = {
          id: product._id,
          name: product.name,
          description: product.description,
          price: product.price || 0,
          image: product.image,
          raw: product.raw,
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(parsed));
      } catch (e) {
        // ignore
      }
    }
  };

  const goBack = () => navigate("/builder/step/1");
  const goNext = () => {
    if (!selections?.stages) {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed?.selections?.stages &&
            typeof setSelection === "function"
          ) {
            setSelection("stages", parsed.selections.stages);
          }
        }
      } catch (e) {}
    }

    if (!selections?.stages) {
      return alert("Please select a base model in Step 1 first.");
    }

    navigate("/builder/step/3");
  };

  const selectedTechId = selections?.technology?.id;

  const customizationTotal = Object.values(selections || {}).reduce(
    (sum, s) => sum + (s?.price || 0),
    0
  );
  const subtotal = BASE_PRICE + customizationTotal;
  const gstAmount = Math.round((subtotal * GST_PERCENT) / 100);

  // helper to render image and append cacheBust if present
  const srcFor = (p) => {
    const src =
      p.image ||
      (p.raw && p.raw.images && p.raw.images[0]) ||
      "/placeholder.png";
    if (!src) return "/placeholder.png";
    // if src looks like absolute URL, keep as-is; if server-relative, keep as-is too.
    // append cacheBust param if present to force reload when updated via socket
    return p.cacheBust
      ? `${src}${src.includes("?") ? "&" : "?"}v=${p.cacheBust}`
      : src;
  };

  return (
    <div className="bg-light min-vh-100">
      <header className="bg-primary text-white text-center py-4 mb-4">
        <h2 className="fw-bold mb-1">Build Your RO — Step 2</h2>
        <p className="mb-0 text-white-50">
          Add additional technology (admin-managed)
        </p>
      </header>

      <div className="container mb-5">
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-4">
              <div className="card-body">
                <h4 className="fw-bold mb-2">Additional Technology</h4>
                <p className="text-muted mb-4">
                  Only admin items that are categorized as{" "}
                  <strong>RO Builder — Step 2</strong> appear here.
                </p>

                {loadingAdminStep2 ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" />
                  </div>
                ) : adminStep2Products.length === 0 ? (
                  <div className="text-muted">
                    No add-ons published for builder-step-2.
                  </div>
                ) : (
                  <div className="row g-3">
                    {adminStep2Products.map((p) => {
                      const selected = String(selectedTechId) === String(p._id);
                      return (
                        <div key={p._id} className="col-6 col-md-4 mb-2">
                          <div
                            className={`card h-100 border ${
                              selected
                                ? "border-primary bg-primary bg-opacity-10"
                                : "border-light"
                            }`}
                            style={{ cursor: "pointer" }}
                            onClick={() => selectTechnology(p)}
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
                                src={srcFor(p)}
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
                Back (Step 1)
              </button>
              <div>
                <button className="btn btn-primary" onClick={goNext}>
                  Next Step
                </button>
              </div>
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
                    <span className="text-muted">GST (18%)</span>
                    <span>₹{formatCurrency(gstAmount)}</span>
                  </div>

                  <div className="mt-3">
                    <button
                      className="btn btn-outline-success w-100"
                      onClick={() => navigate("/builder/step/3")}
                    >
                      Proceed to Pump & Review
                    </button>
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

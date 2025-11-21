// client/src/pages/ROBuilderStep2.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useBuilder } from "../BuilderContext";
import socket, { ensureConnected } from "../socket";
import makeUrl from "../utils/makeUrl";

const DRAFT_KEY = "ro_builder_draft";
const GST_PERCENT = 18;

// Small helper to format currency
function formatCurrency(n) {
  if (typeof n !== "number") n = Number(n || 0);
  return n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

// Normalize product shape and ensure image urls are absolute via makeUrl()
function normalizeProduct(p, opts = {}) {
  const rawImages = Array.isArray(p.images) ? p.images : p.image ? [p.image] : [];
  const images = rawImages.length
    ? rawImages.map((u) => (u ? makeUrl(u) : "/placeholder.png")).filter(Boolean)
    : ["/placeholder.png"];

  const normalized = {
    _id: p._id || p.id,
    name: p.name || p.title || "Untitled",
    description: p.description || "",
    price: Number(p.price || p.mrp || 0),
    image: images[0] || "/placeholder.png",
    images,
    raw: p,
    // optional cacheBust to force reload when updated via socket
    cacheBust: opts.cacheBust || null,
  };
  return normalized;
}

/**
 * Relaxed Step-2 detector
 *
 * Accepts products that explicitly mention "step 2", "builder-step-2", or have tags/categories
 * that clearly target builder step 2. We keep it permissive enough so admin can mark items
 * without an extremely rigid exact phrase.
 */
function isStep2CategoryRaw(p) {
  const joinField = (x) => (Array.isArray(x) ? x.join(" ") : x || "");
  const combined =
    `${p.category || ""} ${joinField(p.tags)} ${p.slug || ""} ${p.title || ""} ${p.name || ""}`
      .toString()
      .toLowerCase();

  if (!combined) return false;

  // direct markers
  if (combined.includes("builder-step-2")) return true;
  if (combined.includes("builder step 2")) return true;
  if (/\b(step[\s-]*2)\b/.test(combined)) return true; // matches "step 2" or "step-2"

  // also accept admin labels that might be written as "ro builder — step 2"
  if (combined.includes("ro builder") && combined.includes("step 2")) return true;

  // fallback: some admins tag as "builder" + "step2" or "step-2" separately
  if (combined.includes("builder") && combined.includes("step")) {
    // ensure there's a "2" somewhere nearby
    if (combined.includes("2") || combined.includes("two")) return true;
  }

  return false;
}

/**
 * Fetch helper: try admin and public endpoints in parallel and return the first usable dataset
 * within timeoutMs. This speeds up load when one endpoint is slow.
 */
async function fetchProductsFast(timeoutMs = 6000) {
  const adminPromise = api.get("/api/admin/products").catch(() => null);
  const publicPromise = api.get("/api/products", { params: { limit: 500 } }).catch(() => null);

  // use Promise.race but with timeout fallback
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs));
  const first = await Promise.race([adminPromise, publicPromise, timeout]);

  // prefer a usable first response
  if (first && first.data) {
    const data = first.data;
    if (Array.isArray(data) && data.length) return data;
    if (!Array.isArray(data) && data?.items && data.items.length) return data.items;
  }

  // otherwise wait for both to settle and prefer admin -> public -> empty
  const [aSettled, pSettled] = await Promise.allSettled([adminPromise, publicPromise]);
  const a = aSettled.status === "fulfilled" ? aSettled.value : null;
  const p = pSettled.status === "fulfilled" ? pSettled.value : null;

  if (a && Array.isArray(a.data) && a.data.length) return a.data;
  if (p) {
    const raw = p.data;
    return Array.isArray(raw) ? raw : raw?.items || [];
  }

  return [];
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
      if ((!selections || !selections.stages) && typeof window !== "undefined") {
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

  // Load admin products for step 2 (fast strategy + realtime)
  useEffect(() => {
    let mounted = true;
    setLoadingAdminStep2(true);

    async function loadAdminStep2() {
      try {
        const items = await fetchProductsFast(6000);

        if (!mounted) return;

        // filter for step-2 category and normalize images
        const filtered = (items || [])
          .filter((p) => isStep2CategoryRaw(p))
          .map((p) => normalizeProduct(p));

        if (mounted) setAdminStep2Products(filtered);
      } catch (err) {
        console.error("loadAdminStep2 failed", err);
        if (mounted) setAdminStep2Products([]);
      } finally {
        if (mounted) setLoadingAdminStep2(false);
        if (mounted) setLoading(false);
      }
    }

    loadAdminStep2();

    // socket handlers to keep list realtime (add/update/delete)
    const handleAdminChange = (payload) => {
      try {
        if (!payload) return;
        const product = payload.product || payload;
        const action = payload.action || payload.type || null;
        if (!product) return;

        const inStep2 = isStep2CategoryRaw(product);
        const normalized = normalizeProduct(product, { cacheBust: Date.now() });

        setAdminStep2Products((prev) => {
          // removed or moved out of step2
          if (!inStep2 || action === "removed" || action === "deleted") {
            return prev.filter((x) => String(x._id) !== String(normalized._id));
          }

          // update existing
          const found = prev.find((x) => String(x._id) === String(normalized._id));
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
    const onUpdated = (p) => handleAdminChange({ action: "updated", product: p });
    const onDeleted = (p) => handleAdminChange({ action: "removed", product: p });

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
          if (parsed?.selections?.stages && typeof setSelection === "function") {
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

  // compute the customization total by summing selection prices (no base price)
  const customizationTotal = Object.values(selections || {}).reduce(
    (sum, s) => sum + (s?.price || 0),
    0
  );

  // NOTE: base price removed — GST applied on selected customizations only
  const gstAmount = Math.round((customizationTotal * GST_PERCENT) / 100);

  // helper to render image and append cacheBust if present
  const srcFor = (p) => {
    const src = p.image || (p.raw && p.raw.images && p.raw.images[0]) || "/placeholder.png";
    if (!src) return "/placeholder.png";
    return p.cacheBust ? `${src}${src.includes("?") ? "&" : "?"}v=${p.cacheBust}` : src;
  };

  return (
    <div className="bg-light min-vh-100">
      <header className="bg-primary text-white text-center py-4 mb-4">
        <h2 className="fw-bold mb-1">Build Your RO — Step 2</h2>
        <p className="mb-0 text-white-50">Add additional technology (admin-managed)</p>
      </header>

      <div className="container mb-5">
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card shadow-sm mb-4">
              <div className="card-body">
                <h4 className="fw-bold mb-2">Additional Technology</h4>
                <p className="text-muted mb-4">
                  Only admin items that are categorized as <strong>RO Builder — Step 2</strong> appear here.
                </p>

                {loadingAdminStep2 ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" />
                  </div>
                ) : adminStep2Products.length === 0 ? (
                  <div className="text-muted">No add-ons published for builder-step-2.</div>
                ) : (
                  <div className="row g-3">
                    {adminStep2Products.map((p) => {
                      const selected = String(selectedTechId) === String(p._id);
                      return (
                        <div key={p._id} className="col-6 col-md-4 mb-2">
                          <div
                            className={`card h-100 border ${
                              selected ? "border-primary bg-primary bg-opacity-10" : "border-light"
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
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                                onError={(e) => {
                                  e.currentTarget.onerror = null;
                                  e.currentTarget.src = "/placeholder.png";
                                }}
                              />
                            </div>

                            <div className="card-body p-3">
                              <h6 className="mb-1" style={{ fontSize: 14 }}>{p.name}</h6>
                              <div className="small text-muted" style={{ fontSize: 12 }}>
                                {(p.description || "").slice(0, 80)}
                              </div>

                              <div className="d-flex justify-content-between align-items-center mt-3">
                                <div className="fw-bold text-primary">₹ {formatCurrency(p.price || 0)}</div>
                                <div className="small text-muted">{selected ? "Selected" : ""}</div>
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
              <button className="btn btn-outline-secondary" onClick={goBack}>Back (Step 1)</button>
              <div>
                <button className="btn btn-primary" onClick={goNext}>Next Step</button>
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
                      <span className="text-secondary fst-italic">Not selected</span>
                    )}
                  </p>
                </div>

                <div className="border-bottom pb-2 mb-2">
                  <p className="text-muted mb-1 small">Technology</p>
                  <p className="mb-0">
                    {selections?.technology?.name || (
                      <span className="text-secondary fst-italic">Not selected</span>
                    )}
                  </p>
                </div>

                <div className="border-top pt-3 small">
                  {/* Base Price row removed per request */}
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Customizations</span>
                    <span className="text-primary">+₹{formatCurrency(customizationTotal)}</span>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">GST ({GST_PERCENT}%)</span>
                    <span>₹{formatCurrency(gstAmount)}</span>
                  </div>

                  <div className="mt-3">
                    <button className="btn btn-outline-success w-100" onClick={() => navigate("/builder/step/3")}>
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

// client/src/admin/AdminProducts.jsx
import { useEffect, useRef, useState } from "react";
import api from "../api";
import socket from "../socket";
import makeUrl from "../utils/makeUrl";
import AdminLayout from "./AdminLayout";

/**
 * Enhanced AdminProducts
 * - Prefers client-side cloudinaryUpload if available (uploads files to Cloudinary and saves product with absolute URLs)
 * - Falls back to multipart/form-data file upload to server when cloudinaryUpload not available
 *
 * To enable Cloudinary flow: create client/src/utils/cloudinaryUpload.js
 * export default async function cloudinaryUpload(file) { ... } -> returns secure absolute URL string
 */

const CATEGORY_OPTIONS = [
  { slug: "domestic-ro", label: "Domestic RO System" },
  { slug: "domestic-spares", label: "Domestic Spares" },
  { slug: "industrial-ro", label: "Industrial RO System" },
  { slug: "industrial-spares", label: "Industrial Spares" },
  { slug: "water-dispenser", label: "Water Dispenser" },
  { slug: "other-products", label: "Other Products" },
  { slug: "offer-products", label: "Offer Products" },
  { slug: "builder-step-2", label: "RO Builder — Step 2" },
  { slug: "builder-step-3", label: "RO Builder — Step 3" },
];

function ensureArrayImages(product) {
  const p = { ...product };
  if (Array.isArray(p.images)) {
    p.images = p.images.slice();
    p.image = p.image || p.images[0] || "";
  } else if (p.image && typeof p.image === "string") {
    p.images = [p.image];
  } else {
    p.images = [];
    p.image = "";
  }
  return p;
}

/* ProductFormModal */
function ProductFormModal({ show, onClose, product, onSaved }) {
  const initial = {
    name: "",
    description: "",
    price: "",
    stock: 0,
    category: CATEGORY_OPTIONS[0].slug,
  };

  const [form, setForm] = useState(initial);
  const [existingImages, setExistingImages] = useState([]); // raw server strings or absolute URLs
  const [newFiles, setNewFiles] = useState([]); // File[]
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const cloudinaryRef = useRef(null);

  // Try to import cloudinaryUpload dynamically (so the file can be optional)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const mod = await import("../utils/cloudinaryUpload").catch(() => null);
        if (mounted) cloudinaryRef.current = mod ? mod.default : null;
      } catch {
        cloudinaryRef.current = null;
      }
    })();
    return () => (mounted = false);
  }, []);

  useEffect(() => {
    if (!product) {
      setForm(initial);
      setExistingImages([]);
    } else {
      setForm({
        name: product.name || "",
        description: product.description || "",
        price: product.price ?? "",
        stock: product.stock ?? 0,
        category: product.category || CATEGORY_OPTIONS[0].slug,
      });

      let imgs = [];
      if (Array.isArray(product.images)) imgs = product.images.slice();
      else if (product.image && typeof product.image === "string") imgs = [product.image];
      setExistingImages(imgs);
    }
    setNewFiles([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  if (!show) return null;

  const handleFiles = (e) => {
    const files = Array.from(e.target.files || []);
    setNewFiles(files);
  };

  const removeExisting = (url) => {
    setExistingImages((s) => s.filter((u) => u !== url));
  };

  async function uploadFilesToCloudinary(files) {
    const uploader = cloudinaryRef.current;
    if (!uploader) return null;
    const uploaded = [];
    for (const f of files) {
      try {
        const url = await uploader(f);
        if (url) uploaded.push(url);
      } catch (err) {
        console.warn("cloudinary upload failed for file", f.name, err);
      }
    }
    return uploaded;
  }

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setUploading(false);

    // Use cloudinaryUpload flow if available
    const useCloudinary = Boolean(cloudinaryRef.current);

    try {
      if (useCloudinary) {
        setUploading(true);
        // 1) upload newFiles to Cloudinary client-side -> get URLs
        const uploadedUrls = (await uploadFilesToCloudinary(newFiles)) || [];

        // 2) Build payload: existingImages + uploadedUrls are the images we want to save
        const imagesToSave = (existingImages || []).concat(uploadedUrls || []);

        const payload = {
          name: form.name,
          description: form.description,
          price: Number(form.price || 0),
          stock: Number(form.stock || 0),
          category: form.category,
          image: imagesToSave[0] || "",
          images: imagesToSave,
        };

        // If editing, call update endpoint (JSON)
        let res;
        if (product && product._id) {
          res = await api.put(`/api/admin/products/${product._id}`, payload);
        } else {
          res = await api.post("/api/admin/products", payload);
        }

        onSaved && onSaved(res.data);
        onClose();
        return;
      }

      // FALLBACK: server-side multipart handling (legacy path)
      const fd = new FormData();
      fd.append("name", form.name);
      fd.append("description", form.description);
      fd.append("price", form.price);
      fd.append("stock", form.stock);
      fd.append("category", form.category || CATEGORY_OPTIONS[0].slug);

      newFiles.forEach((f) => fd.append("images", f));

      // tell server which of the original product images were removed
      if (product && Array.isArray(product.images)) {
        const toRemove = (product.images || []).filter((u) => !existingImages.includes(u));
        if (toRemove.length) fd.append("removeImages", toRemove.join(","));
      } else if (product && product.image && !Array.isArray(product.images)) {
        if (!existingImages.includes(product.image)) {
          fd.append("removeImages", product.image);
        }
      }

      let res;
      if (product && product._id) {
        res = await api.put(`/api/admin/products/${product._id}`, fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        res = await api.post("/api/admin/products", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      onSaved && onSaved(res.data);
      onClose();
    } catch (err) {
      console.error("save product error", err);
      const msg =
        err?.response?.data?.error ||
        (err?.response?.data && JSON.stringify(err.response.data)) ||
        err?.message ||
        "Failed to save product";
      alert(msg);
    } finally {
      setSaving(false);
      setUploading(false);
      setNewFiles([]);
    }
  };

  return (
    <div className="modal show d-block" tabIndex={-1} role="dialog" onClick={onClose} aria-modal="true">
      <div className="modal-dialog modal-lg modal-dialog-centered" role="document" onClick={(e) => e.stopPropagation()}>
        <div className="modal-content shadow-sm">
          <div className="modal-header">
            <h5 className="modal-title">{product ? "Edit product" : "Add product"}</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>

          <form onSubmit={submit}>
            <div className="modal-body">
              <div className="mb-3">
                <label className="form-label small">Name</label>
                <input className="form-control" required value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} aria-label="Product name" />
              </div>

              <div className="mb-3">
                <label className="form-label small">Description</label>
                <textarea className="form-control" rows={3} value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} aria-label="Product description" />
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-3">
                  <label className="form-label small">Price</label>
                  <input className="form-control" type="number" min="0" required value={form.price} onChange={(e) => setForm((s) => ({ ...s, price: e.target.value }))} aria-label="Price" />
                </div>

                <div className="col-md-3">
                  <label className="form-label small">Stock</label>
                  <input className="form-control" type="number" min="0" value={form.stock} onChange={(e) => setForm((s) => ({ ...s, stock: e.target.value }))} aria-label="Stock" />
                </div>

                <div className="col-md-6">
                  <label className="form-label small">Category</label>
                  <select className="form-select" value={form.category} onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))} aria-label="Category">
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mb-3">
                <label className="form-label small">Existing images</label>
                <div className="d-flex flex-wrap gap-2">
                  {existingImages.length === 0 && <div className="text-muted small">No existing images</div>}
                  {existingImages.map((u) => (
                    <div key={u} className="card p-1" style={{ width: 120 }}>
                      <img src={makeUrl(u)} alt="" className="img-fluid rounded" style={{ height: 80, objectFit: "cover", width: "100%" }} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = "/placeholder.png"; }} />
                      <div className="mt-2 d-flex justify-content-between">
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeExisting(u)}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mb-1">
                <label className="form-label small">Upload images (new)</label>
                <input className="form-control" type="file" multiple accept="image/*" onChange={handleFiles} aria-label="Upload images" />
                <div className="mt-2 small text-muted">{newFiles.length > 0 ? newFiles.map((f) => f.name).join(", ") : "No files selected"}</div>
                {cloudinaryRef.current ? (
                  <div className="form-text">Files will be uploaded to Cloudinary (client-side) before saving.</div>
                ) : (
                  <div className="form-text">Files will be sent via multipart/form-data to the server (fallback).</div>
                )}
                {uploading && <div className="mt-2 small text-muted">Uploading files... please wait</div>}
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving || uploading}>
                Cancel
              </button>
              <button className="btn btn-primary" disabled={saving || uploading}>
                {saving || uploading ? "Saving..." : "Save product"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

/* Main AdminProducts component */
export default function AdminProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);

  const productsRef = useRef([]);
  productsRef.current = products;

  const normalizeList = (list) => {
    if (!Array.isArray(list)) return [];
    return list.map((p) => ensureArrayImages(p));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get("/api/admin/products");
      const list = Array.isArray(res.data) ? res.data : [];
      setProducts(normalizeList(list));
    } catch (err) {
      console.warn("Failed to load products", err);
      alert("Failed to load products");
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();

    const handle = (payload) => {
      try {
        if (!payload) return;
        const action = payload.action;
        const product = payload.product;
        if (!action) return;

        setProducts((prev) => {
          if (action === "added") {
            if (!product) return prev;
            if (prev.find((p) => p._id === product._id)) return prev;
            return [ensureArrayImages(product), ...prev];
          }
          if (action === "updated") {
            if (!product) return prev;
            return prev.map((p) => (p._id === product._id ? ensureArrayImages(product) : p));
          }
          if (action === "removed") {
            if (!product) return prev;
            return prev.filter((p) => p._id !== product._id);
          }
          return prev;
        });
      } catch (e) {
        console.warn("Realtime product change handler error", e);
      }
    };

    try {
      if (socket && typeof socket.on === "function") {
        socket.on("admin:product:changed", handle);
      }
    } catch (e) {
      console.warn("socket attach failed", e);
    }

    return () => {
      try {
        if (socket && typeof socket.off === "function") {
          socket.off("admin:product:changed", handle);
        }
      } catch (e) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAdd = () => {
    setEditing(null);
    setShowModal(true);
  };

  const openEdit = (p) => {
    const normalized = ensureArrayImages(JSON.parse(JSON.stringify(p)));
    setEditing(normalized);
    setShowModal(true);
  };

  const onSaved = (p) => {
    if (!p) {
      load();
      return;
    }
    setProducts((prev) => {
      const found = prev.find((x) => x._id === p._id);
      if (found) return prev.map((x) => (x._id === p._id ? ensureArrayImages(p) : x));
      return [ensureArrayImages(p), ...prev];
    });
  };

  const remove = async (p) => {
    if (!window.confirm("Delete product?")) return;
    try {
      await api.delete(`/api/admin/products/${p._id}`);
      setProducts((prev) => prev.filter((x) => x._id !== p._id));
    } catch (err) {
      console.error("Delete product error", err);
      alert(err?.response?.data?.error || "Delete failed");
    }
  };

  const duplicateProduct = (p) => {
    const dup = ensureArrayImages(JSON.parse(JSON.stringify(p)));
    dup._id = undefined;
    dup.name = `${dup.name} (copy)`;
    setEditing(dup);
    setShowModal(true);
  };

  const labelFor = (slugOrLabel) => {
    if (!slugOrLabel) return "—";
    const found = CATEGORY_OPTIONS.find((c) => c.slug === slugOrLabel);
    if (found) return found.label;
    const byLabel = CATEGORY_OPTIONS.find((c) => c.label === slugOrLabel);
    if (byLabel) return byLabel.label;
    return slugOrLabel;
  };

  return (
    <AdminLayout>
      <div className="card p-3">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div>
            <h5 className="mb-0">Products</h5>
            <small className="text-muted">Add, edit and remove store products. Changes are propagated live.</small>
          </div>
          <div>
            <button className="btn btn-sm btn-primary me-2" onClick={openAdd}>
              Add product
            </button>
            <button className="btn btn-sm btn-outline-secondary" onClick={load}>
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status" />
          </div>
        ) : products.length === 0 ? (
          <div className="text-center text-muted py-4">No products</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover align-middle">
              <thead className="table-light">
                <tr>
                  <th style={{ minWidth: 240 }}>Title</th>
                  <th style={{ width: 110 }}>Price</th>
                  <th style={{ width: 90 }}>Stock</th>
                  <th style={{ minWidth: 140 }}>Images</th>
                  <th style={{ width: 220 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const imgs = Array.isArray(p.images) ? p.images : p.image ? [p.image] : [];
                  return (
                    <tr key={p._id}>
                      <td>
                        <div className="fw-semibold">{p.name}</div>
                        <div className="text-muted small">{labelFor(p.category)}</div>
                      </td>
                      <td>₹ {p.price}</td>
                      <td>{p.stock}</td>
                      <td>
                        <div className="d-flex gap-2">
                          {imgs.slice(0, 3).map((u, i) => (
                            <img
                              key={`${p._id}-${i}`}
                              src={makeUrl(u)}
                              alt={p.name || `product-${i}`}
                              className="rounded"
                              style={{ width: 56, height: 40, objectFit: "cover", border: "1px solid #eee" }}
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = "/placeholder.png";
                              }}
                            />
                          ))}
                        </div>
                      </td>
                      <td>
                        <div className="d-flex gap-2">
                          <button className="btn btn-sm btn-outline-primary" onClick={() => openEdit(p)}>
                            Edit
                          </button>
                          <button className="btn btn-sm btn-outline-danger" onClick={() => remove(p)}>
                            Delete
                          </button>
                          <button className="btn btn-sm btn-outline-secondary" onClick={() => duplicateProduct(p)}>
                            Duplicate
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProductFormModal show={showModal} onClose={() => setShowModal(false)} product={editing} onSaved={onSaved} />
    </AdminLayout>
  );
}

// client/src/toasts.js
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

// Simple toast manager: renders in document.body
export function ToastsContainer() {
  const [, setTick] = useState(0);
  const toastsRef = useRef([]);
  useEffect(() => {
    const el = document.createElement("div");
    el.id = "toasts-root";
    document.body.appendChild(el);
    // mount using client root
    const root = createRoot(el);
    root.render(<ToastUI />);
    return () => {
      try {
        root.unmount();
        el.remove();
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export function notify({
  title = "Notice",
  body = "",
  type = "info",
  timeout = 5000,
}) {
  const event = new CustomEvent("app:toast", {
    detail: { title, body, type, timeout },
  });
  window.dispatchEvent(event);
}

function ToastUI() {
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    function onToast(e) {
      const t = { id: Date.now() + Math.random(), ...(e.detail || {}) };
      setToasts((s) => [t, ...s].slice(0, 6));
      if (t.timeout && t.timeout > 0) {
        setTimeout(() => {
          setToasts((s) => s.filter((x) => x.id !== t.id));
        }, t.timeout);
      }
    }
    window.addEventListener("app:toast", onToast);
    return () => window.removeEventListener("app:toast", onToast);
  }, []);
  return (
    <div style={{ position: "fixed", top: 18, right: 18, zIndex: 1080 }}>
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast show mb-2 shadow-sm`}
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          style={{ minWidth: 260 }}
        >
          <div className="toast-header">
            <strong className="me-auto">{t.title}</strong>
            <small className="text-muted ms-2">
              {new Date().toLocaleTimeString()}
            </small>
            <button
              type="button"
              className="btn-close ms-2 mb-1"
              onClick={() => setToasts((s) => s.filter((x) => x.id !== t.id))}
            />
          </div>
          <div className="toast-body">{t.body}</div>
        </div>
      ))}
    </div>
  );
}

export default ToastsContainer;

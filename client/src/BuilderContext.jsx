// client/src/BuilderContext.jsx
import { createContext, useContext, useState } from "react";

/**
 * Simple BuilderContext to keep selections across builder pages.
 * Stores: selections = { stages, technology, pump }
 * Exposes: selections, setSelection, resetSelections
 */

const BuilderContext = createContext(null);

export function BuilderProvider({ children }) {
  const [selections, setSelections] = useState({});
  const setSelection = (stepId, option) =>
    setSelections((s) => ({ ...s, [stepId]: option }));
  const resetSelections = () => setSelections({});
  return (
    <BuilderContext.Provider
      value={{ selections, setSelection, resetSelections }}
    >
      {children}
    </BuilderContext.Provider>
  );
}

export function useBuilder() {
  const ctx = useContext(BuilderContext);
  if (!ctx) throw new Error("useBuilder must be used within BuilderProvider");
  return ctx;
}

// client/src/admin/AdminRoute.jsx
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import api from "../api";

export default function AdminRoute({ children }) {
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .get("/api/auth/me")
      .then((res) => {
        if (!mounted) return;
        const role = res.data?.role || res.data?.user?.role;
        setIsAdmin(role === "admin");
      })
      .catch(() => {
        setIsAdmin(false);
      })
      .finally(() => mounted && setLoading(false));
    return () => (mounted = false);
  }, []);

  if (loading) return <div className="p-4">Checking access...</div>;
  if (!isAdmin) return <Navigate to="/login" replace />;
  return children;
}

// client/src/App.jsx
import "bootstrap/dist/css/bootstrap.min.css";
import React, { Suspense, useContext } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AuthContext from "./context/AuthContext";

// --- Existing pages (kept as-is) ---
import Dashboard from "./Dashboard";
import HomePage from "./HomePage";

import DomesticROPage from "./DomesticROPage";
import DomesticSparesPage from "./DomesticSparesPage";
import DomRoSpareDetailPage from "./DomRoSpareDetailPage";

import IndRoSpareDetailPage from "./IndRoSpareDetailPage";
import IndustrialROPage from "./IndustrialROPage";
import IndustrialSparesPage from "./IndustrialSparesPage";

import CartPage from "./CartPage";
import CheckoutPage from "./CheckoutPage";
import OrderConfirmation from "./OrderConfirmation";
import ProductDetailsPage from "./ProductDetailsPage"; // generic

import ServiceRequestDetailPage from "./ServiceRequestDetailPage";
import ServiceRequestsPage from "./ServiceRequestsPage";

import MyOrdersPage from "./MyOrdersPage";
import OrderTrackingPage from "./OrderTrackingPage";

import Login from "./Login";
import Signup from "./Signup";

import DisProductDetailsPage from "./disProductDetailsPage";
import WaterDispenserPage from "./WaterDispenserPage";

// NEW: Account page
import AccountPage from "./AccountPage";

// RO Builder pages
import ROBuilder from "./pages/ROBuilder";
import ROBuilderStep2 from "./pages/ROBuilderStep2";
import ROBuilderStep3 from "./pages/ROBuilderStep3";

// Builder context provider
import { BuilderProvider } from "./BuilderContext";

// --- Admin pages: lazy loaded (create these files under client/src/admin/*) ---
const AdminDashboard = React.lazy(() => import("./admin/AdminDashboard"));
const AdminUsers = React.lazy(() => import("./admin/AdminUsers"));
const AdminOrders = React.lazy(() => import("./admin/AdminOrders"));
const AdminPayments = React.lazy(() => import("./admin/AdminPayments"));
const AdminProducts = React.lazy(() => import("./admin/AdminProducts"));
const AdminRequests = React.lazy(() => import("./admin/AdminRequestsPage"));

// --- Simple fallback while lazy-loading ---
function LazyFallback() {
  return (
    <div className="container py-5 text-center">
      <div className="spinner-border text-primary" role="status" />
    </div>
  );
}

// ----------------------
// Route guards
// ----------------------

// ProtectedRoute: requires any authenticated user
function ProtectedRoute({ children }) {
  const auth = useContext(AuthContext || React.createContext({ user: null }));
  const user = auth?.user ?? null;
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

// AdminRoute: requires authenticated user with role 'admin'
function AdminRoute({ children }) {
  const auth = useContext(AuthContext || React.createContext({ user: null }));
  const user = auth?.user ?? null;

  if (!user) return <Navigate to="/login" replace />;

  const isAdmin =
    user?.role === "admin" ||
    (user?.email && user.email.toLowerCase().endsWith("@admin.com"));

  if (!isAdmin) return <Navigate to="/dashboard" replace />;

  return children;
}

// Simple Not Found page component
function NotFound() {
  return (
    <div className="container py-5 text-center">
      <h3>Coming Soon....</h3>
      <p className="text-muted">The page you requested doesn't exist.</p>
    </div>
  );
}

function App() {
  return (
    <Suspense fallback={<LazyFallback />}>
      {/* SINGLE BuilderProvider for the app (shares selections across steps) */}
      <BuilderProvider>
        <Routes>
          {/* Home */}
          <Route path="/" element={<HomePage />} />

          {/* Auth */}
          <Route path="/register" element={<Signup />} />
          <Route path="/login" element={<Login />} />

          {/* Dashboard (protected) */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          {/* Account */}
          <Route
            path="/account"
            element={
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/AccountPage"
            element={
              <ProtectedRoute>
                <AccountPage />
              </ProtectedRoute>
            }
          />

          {/* RO Builder - canonical step routes */}
          {/* Redirect /builder -> /builder/step/1 */}
          <Route
            path="/builder"
            element={<Navigate to="/builder/step/1" replace />}
          />

          {/* Step 1 (public) — now uses the shared BuilderProvider */}
          <Route path="/builder/step/1" element={<ROBuilder />} />

          {/* Step 2 (admin-managed products) - protected and shares same BuilderProvider */}
          <Route
            path="/builder/step/2"
            element={
              <ProtectedRoute>
                <ROBuilderStep2 />
              </ProtectedRoute>
            }
          />

          {/* Step 3 (pump / finalize) - protected and shares same BuilderProvider */}
          <Route
            path="/builder/step/3"
            element={
              <ProtectedRoute>
                <ROBuilderStep3 />
              </ProtectedRoute>
            }
          />

          {/* Domestic */}
          <Route path="/domestic-ro" element={<DomesticROPage />} />
          <Route path="/domestic-spares" element={<DomesticSparesPage />} />
          <Route path="/domrospare/:id" element={<DomRoSpareDetailPage />} />

          {/* Water Dispensers */}
          <Route path="/water-dispenser" element={<WaterDispenserPage />} />
          <Route path="/disproduct/:id" element={<DisProductDetailsPage />} />

          {/* Industrial */}
          <Route path="/industrial-ro" element={<IndustrialROPage />} />
          <Route path="/industrial-spares" element={<IndustrialSparesPage />} />
          <Route path="/indrospare/:id" element={<IndRoSpareDetailPage />} />

          {/* Cart / Checkout */}
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/order-confirmation" element={<OrderConfirmation />} />

          {/* Orders */}
          <Route path="/my-orders" element={<MyOrdersPage />} />
          <Route path="/track/:orderId" element={<OrderTrackingPage />} />

          {/* Service Requests */}
          <Route path="/service-requests" element={<ServiceRequestsPage />} />
          <Route
            path="/service-request/:id"
            element={<ServiceRequestDetailPage />}
          />

          {/* Generic product detail */}
          <Route path="/product/:id" element={<ProductDetailsPage />} />

          {/* ----------------- ADMIN AREA ----------------- */}
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <AdminDashboard />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/dashboard"
            element={
              <AdminRoute>
                <AdminDashboard />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <AdminRoute>
                <AdminUsers />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/orders"
            element={
              <AdminRoute>
                <AdminOrders />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/payments"
            element={
              <AdminRoute>
                <AdminPayments />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/products"
            element={
              <AdminRoute>
                <AdminProducts />
              </AdminRoute>
            }
          />

          {/* Admin Requests */}
          <Route
            path="/admin/requests"
            element={
              <AdminRoute>
                <AdminRequests />
              </AdminRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BuilderProvider>
    </Suspense>
  );
}

export default App;

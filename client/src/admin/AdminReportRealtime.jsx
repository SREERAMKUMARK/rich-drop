// client/src/admin/AdminReportRealtime.jsx
import { useEffect, useState } from "react";
import { FaArrowDown, FaArrowUp } from "react-icons/fa";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../api"; // axios client
import socket from "../socket";

const COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ef4444"];

function SmallKPI({ title, value, delta, positive }) {
  return (
    <div className="card p-3">
      <div className="d-flex justify-content-between align-items-start">
        <div>
          <div className="small text-muted">{title}</div>
          <div className="h5 fw-bold mt-1">{value}</div>
        </div>
        <div className="text-end">
          <div
            className={`badge ${
              positive ? "bg-success" : "bg-danger"
            } bg-opacity-10 text-${positive ? "success" : "danger"}`}
          >
            {positive ? <FaArrowUp /> : <FaArrowDown />} {delta}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminReportRealtime() {
  const [metrics, setMetrics] = useState({
    totalOrders: 0,
    totalCustomers: 0,
    totalRevenue: 0,
  });
  const [revenueByMonth, setRevenueByMonth] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [salesByLocation, setSalesByLocation] = useState([]);
  const [salesBreakdown, setSalesBreakdown] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadMetrics() {
    try {
      const resp = await api.get("/api/admin/metrics");
      const data = resp.data;
      setMetrics(data.metrics || {});
      setRevenueByMonth(
        (data.revenueByMonth || []).map((r) => ({
          name: r.name,
          Current: r.total,
        }))
      );
      setTopProducts(data.topProducts || []);
      setSalesByLocation(data.salesByLocation || []);
      // if no breakdown from server, create mock
      setSalesBreakdown(
        data.salesBreakdown || [
          { name: "Direct", value: 300.56 },
          { name: "Affiliate", value: 135.18 },
          { name: "Sponsored", value: 154.02 },
          { name: "E-mail", value: 48.96 },
        ]
      );
    } catch (err) {
      console.warn("Failed to load admin metrics, using fallback", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMetrics();

    // connect socket and join admin room (optional)
    socket.on("connect", () => {
      console.log("socket connected", socket.id);
      // if you want to join a room server-side: emit join with token / role
      // socket.emit("joinAdminRoom", { token: maybeTokenHere });
    });

    // new order arrives
    socket.on("admin:new-order", (order) => {
      console.log("admin:new-order", order);
      // update orders metric and revenue quickly (simple increment)
      setMetrics((m) => ({
        ...m,
        totalOrders: (m.totalOrders || 0) + 1,
        totalRevenue: (m.totalRevenue || 0) + (order.total || 0),
      }));
      // Optionally add to revenue series
      setRevenueByMonth((series) => {
        // update last month point or push new dummy point — simple approach: add to last point
        if (!series || series.length === 0) return series;
        const copy = [...series];
        const last = copy[copy.length - 1];
        last.Current = (last.Current || 0) + (order.total || 0);
        return copy;
      });
      // refresh top products asynchronously
      loadMetrics();
    });

    // user updated
    socket.on("admin:user-updated", (user) => {
      console.log("admin:user-updated", user);
      // refresh quick metrics
      loadMetrics();
    });

    socket.on("admin:payment-updated", (payload) => {
      console.log("admin:payment-updated", payload);
      loadMetrics();
    });

    socket.on("admin:product-updated", () => {
      // product changes might affect top-products
      loadMetrics();
    });

    return () => {
      socket.off("connect");
      socket.off("admin:new-order");
      socket.off("admin:user-updated");
      socket.off("admin:payment-updated");
      socket.off("admin:product-updated");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // small helpers
  const formatCurrency = (v) => "₹ " + Number(v || 0).toLocaleString();

  return (
    <div className="container py-4">
      <h3 className="mb-3">Admin Report (Realtime)</h3>

      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <SmallKPI
            title="Total Orders"
            value={metrics.totalOrders}
            delta="—"
            positive
          />
        </div>
        <div className="col-md-3">
          <SmallKPI
            title="Total Customers"
            value={metrics.totalCustomers}
            delta="—"
            positive
          />
        </div>
        <div className="col-md-3">
          <SmallKPI
            title="Total Revenue"
            value={formatCurrency(metrics.totalRevenue)}
            delta="—"
            positive
          />
        </div>
        <div className="col-md-3">
          <SmallKPI
            title="Top Product"
            value={(topProducts[0] && topProducts[0].name) || "—"}
            delta="—"
            positive
          />
        </div>
      </div>

      <div className="row g-3">
        <div className="col-lg-8">
          <div className="card p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <div>
                <strong>Revenue</strong>
              </div>
              <div>
                <small className="text-muted">Live updates enabled</small>
              </div>
            </div>
            <div style={{ height: 280 }}>
              <ResponsiveContainer>
                <LineChart data={revenueByMonth}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="Current"
                    stroke="#4f46e5"
                    strokeWidth={3}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-3 mt-3">
            <div className="d-flex justify-content-between">
              <div>
                <strong>Top Selling Products</strong>
              </div>
              <div>
                <button
                  className="btn btn-sm btn-outline-secondary"
                  onClick={loadMetrics}
                >
                  Refresh
                </button>
              </div>
            </div>
            <div className="table-responsive mt-2">
              <table className="table table-hover">
                <thead className="table-light small">
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{p.qty}</td>
                      <td>{formatCurrency(p.amount || p.revenue)}</td>
                    </tr>
                  ))}
                  {topProducts.length === 0 && (
                    <tr>
                      <td colSpan="3" className="text-muted">
                        No data
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <div className="card p-3 mb-3">
            <strong>Sales by location</strong>
            <div className="mt-2">
              {salesByLocation.map((s, i) => {
                const max = Math.max(...salesByLocation.map((x) => x.value), 1);
                const pct = Math.round((s.value / max) * 100);
                return (
                  <div key={s.city} className="mb-2">
                    <div className="d-flex justify-content-between small">
                      <div>{s.city}</div>
                      <div>{Number(s.value).toLocaleString()}</div>
                    </div>
                    <div className="progress" style={{ height: 6 }}>
                      <div
                        className="progress-bar"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card p-3">
            <strong>Sales breakdown</strong>
            <div className="d-flex mt-3">
              <div style={{ width: 120, height: 120 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={salesBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={30}
                      outerRadius={50}
                      paddingAngle={4}
                    >
                      {salesBreakdown.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="ms-3">
                {salesBreakdown.map((s, i) => (
                  <div
                    key={s.name}
                    className="small mb-1 d-flex align-items-center"
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        background: COLORS[i % COLORS.length],
                        display: "inline-block",
                        marginRight: 8,
                      }}
                    />
                    <strong className="me-2">{s.name}</strong>
                    <span className="text-muted">
                      ₹ {Number(s.value).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

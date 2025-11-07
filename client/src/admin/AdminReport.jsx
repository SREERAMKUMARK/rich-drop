// client/src/admin/AdminReport.jsx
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

const KPI = ({ title, value, hint, delta, positive }) => (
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
        <div className="small text-muted mt-1">{hint}</div>
      </div>
    </div>
  </div>
);

const COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ef4444"];

export default function AdminReport() {
  const [metrics, setMetrics] = useState({
    totalSales: "₹ 0",
    totalOrders: 0,
    totalRevenue: "₹ 0",
    totalCustomers: 0,
  });
  const [revenueSeries, setRevenueSeries] = useState([]);
  const [salesByLocation, setSalesByLocation] = useState([]);
  const [salesBreakdown, setSalesBreakdown] = useState([]);
  const [topProducts, setTopProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Example static fallback/demo data
  function demoData() {
    setMetrics({
      totalSales: "₹ 34,456.00",
      totalOrders: 3456,
      totalRevenue: "₹ 1,456.00",
      totalCustomers: 42456,
    });
    setRevenueSeries([
      { name: "Jan", Current: 120000, Previous: 90000 },
      { name: "Feb", Current: 140000, Previous: 110000 },
      { name: "Mar", Current: 100000, Previous: 130000 },
      { name: "Apr", Current: 170000, Previous: 150000 },
      { name: "May", Current: 190000, Previous: 160000 },
      { name: "Jun", Current: 220000, Previous: 205000 },
    ]);
    setSalesByLocation([
      { city: "New York", value: 72000 },
      { city: "San Francisco", value: 39000 },
      { city: "Sydney", value: 25000 },
      { city: "Singapore", value: 61000 },
    ]);
    setSalesBreakdown([
      { name: "Direct", value: 300.56 },
      { name: "Affiliate", value: 135.18 },
      { name: "Sponsored", value: 154.02 },
      { name: "E-mail", value: 48.96 },
    ]);
    setTopProducts([
      {
        id: 1,
        name: "Shirt",
        price: 76.89,
        category: "Men",
        qty: 128,
        amount: 6647.15,
      },
      {
        id: 2,
        name: "T-Shirt",
        price: 79.8,
        category: "Women",
        qty: 89,
        amount: 647.15,
      },
      {
        id: 3,
        name: "Pant",
        price: 86.65,
        category: "Kids",
        qty: 74,
        amount: 6647.15,
      },
      {
        id: 4,
        name: "Sweater",
        price: 56.07,
        category: "Men",
        qty: 69,
        amount: 6647.15,
      },
      {
        id: 5,
        name: "Light Jacket",
        price: 36.0,
        category: "Women",
        qty: 65,
        amount: 6647.15,
      },
    ]);
    setLoading(false);
  }

  async function fetchMetrics() {
    // Replace with your real API endpoints. This is a placeholder showing how you'd fetch:
    // const resp = await api.get("/api/admin/metrics");
    // setMetrics(resp.data.metrics);
    // setRevenueSeries(resp.data.revenueSeries);
    // setSalesByLocation(resp.data.salesByLocation);
    // setSalesBreakdown(resp.data.salesBreakdown);
    // setTopProducts(resp.data.topProducts);
    // For now: demo
    try {
      // attempt to fetch real metrics, but fallback to demo so page always works
      // Uncomment and adapt to your server API if implemented
      // const resp = await api.get("/api/admin/metrics");
      // if (resp?.data) { ... }
      demoData();
    } catch (err) {
      console.warn("fetchMetrics failed, using demo data", err);
      demoData();
    }
  }

  useEffect(() => {
    fetchMetrics();
  }, []);

  return (
    <div className="container py-4">
      <h3 className="mb-3">Report Analysis</h3>
      <div className="row g-3 mb-3">
        <div className="col-md-3">
          <KPI
            title="Total Sales"
            value={metrics.totalSales}
            hint="in the last month"
            delta="14%"
            positive
          />
        </div>
        <div className="col-md-3">
          <KPI
            title="Total Orders"
            value={metrics.totalOrders}
            hint="recent"
            delta="17%"
            positive={false}
          />
        </div>
        <div className="col-md-3">
          <KPI
            title="Total Revenue"
            value={metrics.totalRevenue}
            hint="in the last month"
            delta="14%"
            positive
          />
        </div>
        <div className="col-md-3">
          <KPI
            title="Total Customers"
            value={metrics.totalCustomers}
            hint="in the last month"
            delta="11%"
            positive={false}
          />
        </div>
      </div>
      <div className="row g-3">
        {/* Left: large revenue chart */}
        <div className="col-lg-8">
          <div className="card p-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <div>
                <div className="fw-semibold">Revenue</div>
                <div className="small text-muted">
                  Current Week $58,211 • Previous Week $68,768
                </div>
              </div>
              <div>
                <button className="btn btn-sm btn-outline-secondary me-2">
                  Export
                </button>
                <button className="btn btn-sm btn-outline-secondary">
                  Filter
                </button>
              </div>
            </div>

            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <LineChart data={revenueSeries}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <YAxis />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="Current"
                    stroke="#10b981"
                    strokeWidth={3}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="Previous"
                    stroke="#4f46e5"
                    strokeWidth={3}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Top selling table */}
          <div className="card p-3 mt-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <div className="fw-semibold">Top Selling Products</div>
              <div>
                <button className="btn btn-outline-secondary btn-sm me-2">
                  Filter
                </button>
                <button className="btn btn-primary btn-sm">See All</button>
              </div>
            </div>

            <div className="table-responsive">
              <table className="table table-hover">
                <thead className="table-light small">
                  <tr>
                    <th>Product Name</th>
                    <th>Price</th>
                    <th>Category</th>
                    <th>Quantity</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {topProducts.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>₹ {p.price.toFixed(2)}</td>
                      <td>{p.category}</td>
                      <td>{p.qty}</td>
                      <td>₹ {p.amount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: small cards */}
        <div className="col-lg-4">
          <div className="card p-3 mb-3">
            <div className="fw-semibold">Sales By Location</div>
            <div className="mt-3">
              {salesByLocation.map((s, i) => {
                const max = Math.max(...salesByLocation.map((x) => x.value));
                const pct = Math.round((s.value / (max || 1)) * 100);
                return (
                  <div key={s.city} className="mb-3">
                    <div className="d-flex justify-content-between">
                      <div className="small">{s.city}</div>
                      <div className="small text-muted">
                        {s.value.toLocaleString()}
                      </div>
                    </div>
                    <div className="progress" style={{ height: 6 }}>
                      <div
                        className="progress-bar"
                        role="progressbar"
                        style={{ width: `${pct}%` }}
                        aria-valuenow={pct}
                        aria-valuemin="0"
                        aria-valuemax="100"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card p-3 mb-3">
            <div className="fw-semibold">Total Sales</div>
            <div className="d-flex align-items-center mt-3">
              <div style={{ width: 120, height: 120 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={salesBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={36}
                      outerRadius={54}
                      paddingAngle={4}
                    >
                      {salesBreakdown.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={COLORS[index % COLORS.length]}
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="ms-3">
                <div className="small text-muted">Breakdown</div>
                <div className="mt-2">
                  {salesBreakdown.map((s, i) => (
                    <div
                      key={s.name}
                      className="d-flex align-items-center small mb-1"
                    >
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          background: COLORS[i % COLORS.length],
                          display: "inline-block",
                          borderRadius: 3,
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

          {/* Monthly target card */}
          <div className="card p-3">
            <div className="fw-semibold">Monthly Target</div>
            <div className="text-center mt-3">
              <div className="display-6 fw-bold">75.34%</div>
              <div className="small text-muted">
                You earn $3267 today, it's higher than last month
              </div>
              <div className="row mt-3 text-center">
                <div className="col">
                  <div className="small text-muted">Target</div>
                  <div>₹ 25k</div>
                </div>
                <div className="col">
                  <div className="small text-muted">Revenue</div>
                  <div>₹ 18k</div>
                </div>
                <div className="col">
                  <div className="small text-muted">Today</div>
                  <div>₹ 1.8k</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>{" "}
      {/* end row */}
    </div>
  );
}

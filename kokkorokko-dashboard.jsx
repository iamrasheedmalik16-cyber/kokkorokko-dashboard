import { useState, useEffect, useCallback, useRef } from "react";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from "recharts";

// ─── THEME & CONSTANTS ────────────────────────────────────────────────────────
const THEME = {
  saffron: "#E8870A",
  saffronLight: "#F5A832",
  saffronDark: "#C4700A",
  burgundy: "#7B1D1D",
  burgundyLight: "#9B3A3A",
  cream: "#FFF8F0",
  creamDark: "#F5EBD8",
  dark: "#1A0A00",
  darkCard: "#2A1200",
  charcoal: "#3D2010",
  text: "#1A0A00",
  textMuted: "#7A5C3A",
  border: "#E8D5B7",
  success: "#2D8A4E",
  danger: "#C0392B",
  info: "#1565C0",
};

const INITIAL_PRODUCTS = [
  { id: 1, name: "Chicken Biriyani", price: 120, category: "Biriyani", active: true },
  { id: 2, name: "Mutton Biriyani", price: 160, category: "Biriyani", active: true },
  { id: 3, name: "Egg Biriyani", price: 80, category: "Biriyani", active: true },
  { id: 4, name: "Chicken 65", price: 100, category: "Starters", active: true },
  { id: 5, name: "Cold Drinks", price: 30, category: "Beverages", active: true },
];

const EXPENSE_CATEGORIES = [
  "Chicken", "Mutton", "Rice", "Onion", "Oil", "Masala", "Gas",
  "Salary", "Electricity", "Rent", "Packaging", "Transport",
  "Eggs", "Curd", "Tomato", "Miscellaneous"
];

const INVENTORY_ITEMS = [
  { id: 1, name: "Chicken", unit: "kg", minStock: 5 },
  { id: 2, name: "Rice", unit: "kg", minStock: 10 },
  { id: 3, name: "Oil", unit: "L", minStock: 3 },
  { id: 4, name: "Masala", unit: "kg", minStock: 1 },
  { id: 5, name: "Eggs", unit: "dozen", minStock: 2 },
  { id: 6, name: "Curd", unit: "kg", minStock: 2 },
  { id: 7, name: "Onion", unit: "kg", minStock: 5 },
  { id: 8, name: "Tomato", unit: "kg", minStock: 3 },
  { id: 9, name: "Gas Cylinder", unit: "nos", minStock: 1 },
  { id: 10, name: "Packaging Boxes", unit: "nos", minStock: 50 },
  { id: 11, name: "Water Bottles", unit: "nos", minStock: 20 },
];

const PAYMENT_METHODS = ["Cash", "UPI", "Card"];
const ROLES = ["Chef", "Helper", "Cashier", "Delivery", "Manager"];
const CHART_COLORS = ["#E8870A", "#7B1D1D", "#2D8A4E", "#1565C0", "#8E44AD", "#E67E22"];

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const today = () => new Date().toISOString().split("T")[0];
const genId = () => Date.now() + Math.random();

// ─── STORAGE ENGINE ───────────────────────────────────────────────────────────
// Centralised read / write so every hook goes through the same code path.
const Storage = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      const parsed = JSON.parse(raw);
      // guard against a corrupt write that stored `null` or `undefined`
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      const serialised = JSON.stringify(value);
      localStorage.setItem(key, serialised);
      // Verify the write actually landed (detects storage-quota errors silently)
      const verify = localStorage.getItem(key);
      return verify === serialised;
    } catch {
      return false;
    }
  },
};

// ─── PERSISTENT STATE HOOK ────────────────────────────────────────────────────
// Fix: keep a ref that always holds the latest value so the setter never
// closes over a stale copy. The setter itself is stable (empty deps array)
// so it is safe to use inside other callbacks without re-renders.
function useLocalStorage(key, initial) {
  // Lazy-initialise from storage on first render only.
  const [val, setVal] = useState(() => Storage.read(key, initial));

  // Mirror of current value that is always up-to-date even inside closures.
  const valRef = useRef(val);
  useEffect(() => { valRef.current = val; }, [val]);

  // Stable setter — never stale, always writes through to localStorage.
  const save = useCallback((updater) => {
    setVal((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      // Write happens inside the setState callback so `next` is always the
      // value React will commit — no race between state and storage.
      Storage.write(key, next);
      valRef.current = next;
      return next;
    });
  }, [key]); // key never changes, so this callback is created exactly once

  return [val, save];
}

// ─── SAVE-STATUS TOAST ────────────────────────────────────────────────────────
// Lightweight global event bus so any setter can trigger the toast without
// prop-drilling a callback all the way down.
const SaveBus = {
  _listeners: [],
  emit() { this._listeners.forEach((fn) => fn()); },
  on(fn) { this._listeners.push(fn); return () => { this._listeners = this._listeners.filter(f => f !== fn); }; },
};

function SaveToast() {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const off = SaveBus.on(() => {
      setVisible(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setVisible(false), 1800);
    });
    return off;
  }, []);

  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: THEME.success, color: "white",
      padding: "10px 18px", borderRadius: 12,
      fontSize: 13, fontWeight: 600,
      boxShadow: "0 4px 20px rgba(0,0,0,0.18)",
      display: "flex", alignItems: "center", gap: 8,
      transition: "opacity 0.3s, transform 0.3s",
      opacity: visible ? 1 : 0,
      transform: visible ? "translateY(0)" : "translateY(12px)",
      pointerEvents: "none",
    }}>
      <Icon name="check" size={15} color="white" /> Saved
    </div>
  );
}

// Wrap the real save so it also fires the toast.
function usePersistedState(key, initial) {
  const [val, rawSave] = useLocalStorage(key, initial);
  const save = useCallback((updater) => {
    rawSave(updater);
    SaveBus.emit();
  }, [rawSave]);
  return [val, save];
}

// ─── ICON COMPONENTS ──────────────────────────────────────────────────────────
const Icon = ({ name, size = 20, color = "currentColor" }) => {
  const icons = {
    dashboard: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />,
    sales: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />,
    expense: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />,
    investment: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />,
    products: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />,
    inventory: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />,
    employees: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />,
    analytics: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />,
    reports: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
    settings: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />,
    plus: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />,
    trash: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />,
    edit: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />,
    check: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />,
    alert: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />,
    star: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />,
    search: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />,
    download: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />,
    menu: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />,
    close: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />,
    sun: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />,
    moon: <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />,
    chef: <><circle cx="12" cy="8" r="3" stroke={color} strokeWidth={2} fill="none"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 8a3 3 0 016 0c0 1.66-1.34 3-3 3s-3-1.34-3-3zM3 20v-1a7 7 0 0114 0v1" /></>,
  };
  return (
    <svg width={size} height={size} fill="none" stroke={color} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      {icons[name] || icons.dashboard}
    </svg>
  );
};

// ─── SHARED UI COMPONENTS ─────────────────────────────────────────────────────
const Card = ({ children, className = "", onClick }) => (
  <div
    onClick={onClick}
    className={`rounded-2xl border shadow-sm ${className}`}
    style={{ background: "white", borderColor: THEME.border }}
  >{children}</div>
);

const StatCard = ({ label, value, sub, icon, color, trend }) => (
  <Card className="p-4 flex flex-col gap-2">
    <div className="flex items-center justify-between">
      <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: THEME.textMuted }}>{label}</span>
      <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: color + "20" }}>
        <Icon name={icon} size={18} color={color} />
      </div>
    </div>
    <div className="text-2xl font-bold" style={{ color: THEME.dark }}>{value}</div>
    {sub && <div className="text-xs" style={{ color: trend === "up" ? THEME.success : trend === "down" ? THEME.danger : THEME.textMuted }}>{sub}</div>}
  </Card>
);

const Input = ({ label, type = "text", value, onChange, options, required, placeholder }) => (
  <div className="flex flex-col gap-1">
    {label && <label className="text-xs font-semibold" style={{ color: THEME.textMuted }}>{label}{required && <span style={{ color: THEME.danger }}> *</span>}</label>}
    {type === "select" ? (
      <select value={value} onChange={e => onChange(e.target.value)}
        className="rounded-xl border px-3 py-2 text-sm outline-none focus:ring-2"
        style={{ borderColor: THEME.border, background: "white", color: THEME.dark, focusRingColor: THEME.saffron }}>
        <option value="">Select…</option>
        {options?.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    ) : type === "textarea" ? (
      <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={3}
        className="rounded-xl border px-3 py-2 text-sm outline-none resize-none"
        style={{ borderColor: THEME.border, color: THEME.dark }} />
    ) : (
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} required={required}
        className="rounded-xl border px-3 py-2 text-sm outline-none"
        style={{ borderColor: THEME.border, color: THEME.dark, background: "white" }} />
    )}
  </div>
);

const Btn = ({ children, onClick, variant = "primary", size = "md", disabled, type = "button" }) => {
  const styles = {
    primary: { background: THEME.saffron, color: "white", border: "none" },
    secondary: { background: "white", color: THEME.saffron, border: `1.5px solid ${THEME.saffron}` },
    danger: { background: THEME.danger, color: "white", border: "none" },
    ghost: { background: "transparent", color: THEME.textMuted, border: "none" },
  };
  const sizes = { sm: "px-3 py-1.5 text-xs", md: "px-4 py-2 text-sm", lg: "px-6 py-3 text-base" };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`rounded-xl font-semibold flex items-center gap-2 cursor-pointer transition-all ${sizes[size]}`}
      style={{ ...styles[variant], opacity: disabled ? 0.5 : 1 }}>
      {children}
    </button>
  );
};

const Badge = ({ children, color }) => (
  <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ background: color + "20", color }}>
    {children}
  </span>
);

const SectionHeader = ({ title, sub, action }) => (
  <div className="flex items-start justify-between mb-6">
    <div>
      <h2 className="text-xl font-bold" style={{ color: THEME.dark }}>{title}</h2>
      {sub && <p className="text-sm mt-0.5" style={{ color: THEME.textMuted }}>{sub}</p>}
    </div>
    {action}
  </div>
);

// ─── LOGO COMPONENT ───────────────────────────────────────────────────────────
const Logo = ({ logoUrl, size = 40 }) => (
  logoUrl
    ? <img src={logoUrl} alt="Logo" style={{ width: size, height: size, borderRadius: 12, objectFit: "cover" }} />
    : (
      <div style={{ width: size, height: size, borderRadius: 12, background: THEME.saffron, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: "white", fontWeight: 900, fontSize: size * 0.4, fontFamily: "serif" }}>K</span>
      </div>
    )
);

// ─── SIDEBAR ──────────────────────────────────────────────────────────────────
const NAV = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "sales", label: "Daily Sales", icon: "sales" },
  { id: "expenses", label: "Expenses", icon: "expense" },
  { id: "investment", label: "Investment", icon: "investment" },
  { id: "products", label: "Products", icon: "products" },
  { id: "inventory", label: "Inventory", icon: "inventory" },
  { id: "employees", label: "Employees", icon: "employees" },
  { id: "analytics", label: "Analytics", icon: "analytics" },
  { id: "reports", label: "Reports", icon: "reports" },
  { id: "settings", label: "Settings", icon: "settings" },
];

const Sidebar = ({ active, setActive, logoUrl, shopName, collapsed, setCollapsed }) => (
  <aside style={{
    width: collapsed ? 64 : 220,
    minHeight: "100vh",
    background: THEME.dark,
    transition: "width 0.2s",
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    position: "fixed",
    top: 0, left: 0, bottom: 0,
    zIndex: 100,
    overflowX: "hidden",
  }}>
    <div style={{ padding: "20px 12px 16px", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${THEME.charcoal}` }}>
      <Logo logoUrl={logoUrl} size={36} />
      {!collapsed && (
        <div style={{ overflow: "hidden" }}>
          <div style={{ color: THEME.saffron, fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", lineHeight: 1.2 }}>{shopName || "Kokkorokko"}</div>
          <div style={{ color: THEME.textMuted, fontSize: 10, whiteSpace: "nowrap" }}>Biriyani Shop</div>
        </div>
      )}
    </div>
    <nav style={{ flex: 1, padding: "12px 8px", display: "flex", flexDirection: "column", gap: 2 }}>
      {NAV.map(n => (
        <button key={n.id} onClick={() => setActive(n.id)}
          style={{
            display: "flex", alignItems: "center", gap: 10, padding: collapsed ? "10px 10px" : "10px 12px",
            borderRadius: 12, border: "none", cursor: "pointer", transition: "all 0.15s",
            background: active === n.id ? THEME.saffron : "transparent",
            color: active === n.id ? "white" : THEME.textMuted,
            justifyContent: collapsed ? "center" : "flex-start",
          }}>
          <Icon name={n.icon} size={18} color={active === n.id ? "white" : THEME.textMuted} />
          {!collapsed && <span style={{ fontSize: 13, fontWeight: active === n.id ? 700 : 500, whiteSpace: "nowrap" }}>{n.label}</span>}
        </button>
      ))}
    </nav>
    <button onClick={() => setCollapsed(!collapsed)} style={{
      margin: 8, padding: 10, borderRadius: 12, border: "none", background: THEME.charcoal,
      color: THEME.textMuted, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <Icon name={collapsed ? "menu" : "close"} size={16} color={THEME.textMuted} />
    </button>
  </aside>
);

// ─── DASHBOARD HOME ────────────────────────────────────────────────────────────
const DashboardHome = ({ sales, expenses, investments, products }) => {
  const todaySales = sales.filter(s => s.date === today()).reduce((a, b) => a + b.total, 0);
  const todayExpenses = expenses.filter(e => e.date === today()).reduce((a, b) => a + b.amount, 0);
  const todayProfit = todaySales - todayExpenses;
  const totalInvestment = investments.reduce((a, b) => a + b.amount, 0);
  const totalSales = sales.reduce((a, b) => a + b.total, 0);
  const totalExpenses = expenses.reduce((a, b) => a + b.amount, 0);
  const netProfit = totalSales - totalExpenses;
  const remainingCash = totalInvestment + totalSales - totalExpenses;

  const now = new Date();
  const monthSales = sales.filter(s => s.date?.slice(0, 7) === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).reduce((a, b) => a + b.total, 0);
  const monthExpenses = expenses.filter(e => e.date?.slice(0, 7) === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`).reduce((a, b) => a + b.amount, 0);
  const monthProfit = monthSales - monthExpenses;
  const todayOrders = sales.filter(s => s.date === today()).length;
  const avgOrder = todayOrders ? (todaySales / todayOrders).toFixed(0) : 0;

  // Build last 7 days data
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const ds = d.toISOString().split("T")[0];
    return {
      day: d.toLocaleDateString("en-IN", { weekday: "short" }),
      sales: sales.filter(s => s.date === ds).reduce((a, b) => a + b.total, 0),
      expenses: expenses.filter(e => e.date === ds).reduce((a, b) => a + b.amount, 0),
    };
  });

  // Expense breakdown
  const expCats = {};
  expenses.forEach(e => { expCats[e.category] = (expCats[e.category] || 0) + e.amount; });
  const expData = Object.entries(expCats).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);

  // Product sales
  const prodSales = {};
  sales.forEach(s => { prodSales[s.product] = (prodSales[s.product] || 0) + s.total; });
  const prodData = Object.entries(prodSales).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 5);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: THEME.dark }}>Good morning! 🍛</h1>
        <p className="text-sm mt-1" style={{ color: THEME.textMuted }}>Here's your business at a glance — {new Date().toLocaleDateString("en-IN", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}</p>
      </div>

      {/* TODAY STATS */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: THEME.saffron }}>Today's Summary</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Today's Sales" value={fmt(todaySales)} icon="sales" color={THEME.saffron} sub={`${todayOrders} orders`} />
          <StatCard label="Today's Expenses" value={fmt(todayExpenses)} icon="expense" color={THEME.burgundy} />
          <StatCard label="Today's Profit" value={fmt(todayProfit)} icon="analytics" color={todayProfit >= 0 ? THEME.success : THEME.danger} trend={todayProfit >= 0 ? "up" : "down"} />
          <StatCard label="Avg Order Value" value={fmt(avgOrder)} icon="star" color={THEME.info} sub={`${todayOrders} orders today`} />
        </div>
      </div>

      {/* OVERALL STATS */}
      <div>
        <p className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: THEME.saffron }}>Overall Business</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Total Investment" value={fmt(totalInvestment)} icon="investment" color={THEME.info} />
          <StatCard label="Remaining Cash" value={fmt(remainingCash)} icon="sales" color={THEME.success} />
          <StatCard label="Monthly Revenue" value={fmt(monthSales)} icon="analytics" color={THEME.saffron} />
          <StatCard label="Monthly Profit" value={fmt(monthProfit)} icon="star" color={monthProfit >= 0 ? THEME.success : THEME.danger} trend={monthProfit >= 0 ? "up" : "down"} />
        </div>
      </div>

      {/* CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Sales vs Expenses — Last 7 Days</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={last7}>
              <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <YAxis tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <Tooltip formatter={v => fmt(v)} />
              <Legend />
              <Bar dataKey="sales" fill={THEME.saffron} radius={[6, 6, 0, 0]} name="Sales" />
              <Bar dataKey="expenses" fill={THEME.burgundy} radius={[6, 6, 0, 0]} name="Expenses" />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Expense Breakdown</h3>
          {expData.length === 0 ? (
            <div className="flex items-center justify-center h-48" style={{ color: THEME.textMuted }}>No expense data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={expData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {expData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={v => fmt(v)} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Profit Trend — Last 7 Days</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={last7.map(d => ({ ...d, profit: d.sales - d.expenses }))}>
              <defs>
                <linearGradient id="profGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={THEME.success} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={THEME.success} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <YAxis tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <Tooltip formatter={v => fmt(v)} />
              <Area type="monotone" dataKey="profit" stroke={THEME.success} fill="url(#profGrad)" name="Profit" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Top Products by Revenue</h3>
          {prodData.length === 0 ? (
            <div className="flex items-center justify-center h-48" style={{ color: THEME.textMuted }}>No sales data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={prodData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
                <XAxis type="number" tick={{ fontSize: 11, fill: THEME.textMuted }} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 11, fill: THEME.textMuted }} width={110} />
                <Tooltip formatter={v => fmt(v)} />
                <Bar dataKey="value" fill={THEME.saffron} radius={[0, 6, 6, 0]} name="Revenue" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* NET PROFIT SUMMARY */}
      <Card className="p-5" style={{ background: `linear-gradient(135deg, ${THEME.dark} 0%, ${THEME.charcoal} 100%)` }}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Revenue", value: fmt(totalSales), color: THEME.saffron },
            { label: "Total Expenses", value: fmt(totalExpenses), color: THEME.burgundyLight },
            { label: "Net Profit", value: fmt(netProfit), color: netProfit >= 0 ? "#4CAF50" : THEME.danger },
            { label: "ROI", value: totalInvestment ? `${((netProfit / totalInvestment) * 100).toFixed(1)}%` : "N/A", color: THEME.saffronLight },
          ].map(s => (
            <div key={s.label}>
              <div className="text-xs mb-1" style={{ color: "#ffffff80" }}>{s.label}</div>
              <div className="text-xl font-bold" style={{ color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ─── DAILY SALES ──────────────────────────────────────────────────────────────
const SalesPage = ({ sales, setSales, products }) => {
  const [form, setForm] = useState({ date: today(), product: "", qty: 1, price: "", total: "", payment: "Cash", notes: "" });
  const [filter, setFilter] = useState(today());

  const activeProds = products.filter(p => p.active);

  const setField = (k, v) => setForm(f => {
    const next = { ...f, [k]: v };
    if (k === "product") {
      const p = activeProds.find(p => p.name === v);
      if (p) next.price = p.price;
    }
    if (k === "qty" || k === "price") {
      next.total = (Number(k === "qty" ? v : next.qty) * Number(k === "price" ? v : next.price)) || "";
    }
    return next;
  });

  const handleAdd = () => {
    if (!form.product || !form.total) return;
    setSales(s => [...s, { ...form, id: genId(), qty: Number(form.qty), price: Number(form.price), total: Number(form.total) }]);
    setForm(f => ({ ...f, product: "", qty: 1, price: "", total: "", notes: "" }));
  };

  const filtered = sales.filter(s => s.date === filter);
  const dayTotal = filtered.reduce((a, b) => a + b.total, 0);
  const dayOrders = filtered.length;

  return (
    <div className="space-y-6">
      <SectionHeader title="Daily Sales Entry" sub="Record every sale for your shop" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* FORM */}
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add New Sale</h3>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Date" type="date" value={form.date} onChange={v => setField("date", v)} />
            <Input label="Product" type="select" value={form.product} onChange={v => setField("product", v)} options={activeProds.map(p => p.name)} />
            <Input label="Quantity" type="number" value={form.qty} onChange={v => setField("qty", v)} />
            <Input label="Price (₹)" type="number" value={form.price} onChange={v => setField("price", v)} placeholder="Auto from product" />
            <Input label="Total (₹)" type="number" value={form.total} onChange={v => setField("total", v)} />
            <Input label="Payment" type="select" value={form.payment} onChange={v => setField("payment", v)} options={PAYMENT_METHODS} />
          </div>
          <div className="mt-3">
            <Input label="Customer Notes (optional)" type="textarea" value={form.notes} onChange={v => setField("notes", v)} placeholder="Any special notes…" />
          </div>
          <div className="mt-4 flex gap-2">
            <Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Sale</Btn>
          </div>
        </Card>

        {/* DAY SUMMARY */}
        <div className="space-y-3">
          <Card className="p-4">
            <div className="flex items-center gap-2 mb-3">
              <Input label="" type="date" value={filter} onChange={setFilter} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl p-3" style={{ background: THEME.saffron + "15" }}>
                <div className="text-xs font-semibold" style={{ color: THEME.textMuted }}>Day Sales</div>
                <div className="text-xl font-bold" style={{ color: THEME.saffron }}>{fmt(dayTotal)}</div>
              </div>
              <div className="rounded-xl p-3" style={{ background: THEME.success + "15" }}>
                <div className="text-xs font-semibold" style={{ color: THEME.textMuted }}>Orders</div>
                <div className="text-xl font-bold" style={{ color: THEME.success }}>{dayOrders}</div>
              </div>
            </div>
          </Card>
          {/* Payment split */}
          <Card className="p-4">
            <h4 className="text-xs font-bold mb-3" style={{ color: THEME.textMuted }}>PAYMENT SPLIT</h4>
            {PAYMENT_METHODS.map(m => {
              const amt = filtered.filter(s => s.payment === m).reduce((a, b) => a + b.total, 0);
              return (
                <div key={m} className="flex justify-between items-center py-1.5 border-b" style={{ borderColor: THEME.border }}>
                  <span className="text-sm" style={{ color: THEME.dark }}>{m}</span>
                  <span className="font-semibold text-sm" style={{ color: THEME.saffron }}>{fmt(amt)}</span>
                </div>
              );
            })}
          </Card>
        </div>
      </div>

      {/* TABLE */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b" style={{ borderColor: THEME.border }}>
          <h3 className="font-bold text-sm" style={{ color: THEME.dark }}>Sales Records for {filter}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead style={{ background: THEME.creamDark }}>
              <tr>
                {["Product", "Qty", "Price", "Total", "Payment", "Notes", ""].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10" style={{ color: THEME.textMuted }}>No sales recorded for this date</td></tr>
              ) : filtered.map(s => (
                <tr key={s.id} className="border-b" style={{ borderColor: THEME.border }}>
                  <td className="px-4 py-3 font-medium" style={{ color: THEME.dark }}>{s.product}</td>
                  <td className="px-4 py-3" style={{ color: THEME.textMuted }}>{s.qty}</td>
                  <td className="px-4 py-3" style={{ color: THEME.textMuted }}>{fmt(s.price)}</td>
                  <td className="px-4 py-3 font-semibold" style={{ color: THEME.saffron }}>{fmt(s.total)}</td>
                  <td className="px-4 py-3"><Badge color={THEME.info}>{s.payment}</Badge></td>
                  <td className="px-4 py-3 text-xs" style={{ color: THEME.textMuted }}>{s.notes}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setSales(ss => ss.filter(x => x.id !== s.id))} style={{ color: THEME.danger, background: "none", border: "none", cursor: "pointer" }}>
                      <Icon name="trash" size={15} color={THEME.danger} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

// ─── EXPENSES ─────────────────────────────────────────────────────────────────
const ExpensesPage = ({ expenses, setExpenses }) => {
  const [form, setForm] = useState({ date: today(), category: "", amount: "", notes: "" });
  const [filter, setFilter] = useState(today());

  const handleAdd = () => {
    if (!form.category || !form.amount) return;
    setExpenses(e => [...e, { ...form, id: genId(), amount: Number(form.amount) }]);
    setForm(f => ({ ...f, category: "", amount: "", notes: "" }));
  };

  const filtered = expenses.filter(e => e.date === filter);
  const dayTotal = filtered.reduce((a, b) => a + b.amount, 0);

  return (
    <div className="space-y-6">
      <SectionHeader title="Expense Tracker" sub="Track every rupee you spend" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add Expense</h3>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Date" type="date" value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} />
            <Input label="Category" type="select" value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} options={EXPENSE_CATEGORIES} />
            <div className="col-span-2">
              <Input label="Amount (₹)" type="number" value={form.amount} onChange={v => setForm(f => ({ ...f, amount: v }))} placeholder="Enter amount" />
            </div>
            <div className="col-span-2">
              <Input label="Notes" type="textarea" value={form.notes} onChange={v => setForm(f => ({ ...f, notes: v }))} placeholder="Optional notes…" />
            </div>
          </div>
          <div className="mt-4">
            <Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Expense</Btn>
          </div>
        </Card>

        <div className="space-y-3">
          <Card className="p-4">
            <Input label="Filter by Date" type="date" value={filter} onChange={setFilter} />
            <div className="mt-3 rounded-xl p-3" style={{ background: THEME.burgundy + "15" }}>
              <div className="text-xs font-semibold" style={{ color: THEME.textMuted }}>Total Expenses on {filter}</div>
              <div className="text-2xl font-bold mt-1" style={{ color: THEME.burgundy }}>{fmt(dayTotal)}</div>
            </div>
          </Card>
          <Card className="p-4">
            <h4 className="text-xs font-bold mb-2" style={{ color: THEME.textMuted }}>BY CATEGORY</h4>
            {Object.entries(filtered.reduce((a, e) => { a[e.category] = (a[e.category] || 0) + e.amount; return a; }, {})).map(([cat, amt]) => (
              <div key={cat} className="flex justify-between py-1.5 border-b text-sm" style={{ borderColor: THEME.border }}>
                <span style={{ color: THEME.dark }}>{cat}</span>
                <span className="font-semibold" style={{ color: THEME.burgundy }}>{fmt(amt)}</span>
              </div>
            ))}
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="p-4 border-b" style={{ borderColor: THEME.border }}>
          <h3 className="font-bold text-sm" style={{ color: THEME.dark }}>Expense Records for {filter}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead style={{ background: THEME.creamDark }}>
              <tr>
                {["Category", "Amount", "Notes", ""].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={4} className="text-center py-10" style={{ color: THEME.textMuted }}>No expenses for this date</td></tr>
              ) : filtered.map(e => (
                <tr key={e.id} className="border-b" style={{ borderColor: THEME.border }}>
                  <td className="px-4 py-3"><Badge color={THEME.burgundy}>{e.category}</Badge></td>
                  <td className="px-4 py-3 font-semibold" style={{ color: THEME.burgundy }}>{fmt(e.amount)}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: THEME.textMuted }}>{e.notes}</td>
                  <td className="px-4 py-3">
                    <button onClick={() => setExpenses(es => es.filter(x => x.id !== e.id))} style={{ color: THEME.danger, background: "none", border: "none", cursor: "pointer" }}>
                      <Icon name="trash" size={15} color={THEME.danger} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

// ─── INVESTMENT ───────────────────────────────────────────────────────────────
const InvestmentPage = ({ investments, setInvestments, expenses, sales }) => {
  const [form, setForm] = useState({ date: today(), amount: "", source: "", purpose: "" });
  const total = investments.reduce((a, b) => a + b.amount, 0);
  const totalSales = sales.reduce((a, b) => a + b.total, 0);
  const totalExp = expenses.reduce((a, b) => a + b.amount, 0);
  const remaining = total + totalSales - totalExp;

  const handleAdd = () => {
    if (!form.amount) return;
    setInvestments(i => [...i, { ...form, id: genId(), amount: Number(form.amount) }]);
    setForm(f => ({ ...f, amount: "", source: "", purpose: "" }));
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Investment Tracker" sub="Record all capital invested in the business" />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard label="Total Investment" value={fmt(total)} icon="investment" color={THEME.info} />
        <StatCard label="Money Deployed" value={fmt(totalExp)} icon="expense" color={THEME.burgundy} />
        <StatCard label="Remaining Balance" value={fmt(remaining)} icon="sales" color={THEME.success} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add Investment</h3>
          <div className="space-y-3">
            <Input label="Date" type="date" value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} />
            <Input label="Amount (₹)" type="number" value={form.amount} onChange={v => setForm(f => ({ ...f, amount: v }))} />
            <Input label="Source (e.g. Owner, Partner, Loan)" type="text" value={form.source} onChange={v => setForm(f => ({ ...f, source: v }))} />
            <Input label="Purpose" type="text" value={form.purpose} onChange={v => setForm(f => ({ ...f, purpose: v }))} />
          </div>
          <div className="mt-4"><Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Investment</Btn></div>
        </Card>

        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Investment History</h3>
          {investments.length === 0 ? (
            <div className="text-center py-8" style={{ color: THEME.textMuted }}>No investments recorded yet</div>
          ) : investments.map(inv => (
            <div key={inv.id} className="flex items-start justify-between py-3 border-b" style={{ borderColor: THEME.border }}>
              <div>
                <div className="font-semibold text-sm" style={{ color: THEME.dark }}>{inv.source || "Investment"}</div>
                <div className="text-xs mt-0.5" style={{ color: THEME.textMuted }}>{inv.purpose} · {inv.date}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold" style={{ color: THEME.info }}>{fmt(inv.amount)}</span>
                <button onClick={() => setInvestments(is => is.filter(x => x.id !== inv.id))} style={{ color: THEME.danger, background: "none", border: "none", cursor: "pointer" }}>
                  <Icon name="trash" size={14} color={THEME.danger} />
                </button>
              </div>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
};

// ─── PRODUCTS ─────────────────────────────────────────────────────────────────
const ProductsPage = ({ products, setProducts, sales }) => {
  const [form, setForm] = useState({ name: "", price: "", category: "", active: true });

  const handleAdd = () => {
    if (!form.name || !form.price) return;
    setProducts(p => [...p, { ...form, id: genId(), price: Number(form.price), active: true }]);
    setForm({ name: "", price: "", category: "", active: true });
  };

  const prodRevenue = (name) => sales.filter(s => s.product === name).reduce((a, b) => a + b.total, 0);
  const prodQty = (name) => sales.filter(s => s.product === name).reduce((a, b) => a + b.qty, 0);

  const sorted = [...products].sort((a, b) => prodRevenue(b.name) - prodRevenue(a.name));
  const best = sorted[0];
  const least = sorted[sorted.length - 1];

  return (
    <div className="space-y-6">
      <SectionHeader title="Products" sub="Manage your menu items" />

      {best && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4" style={{ borderColor: THEME.success, borderWidth: 2 }}>
            <div className="flex gap-2 items-center mb-1"><Icon name="star" size={16} color={THEME.success} /><span className="text-xs font-bold" style={{ color: THEME.success }}>BEST SELLER</span></div>
            <div className="font-bold" style={{ color: THEME.dark }}>{best.name}</div>
            <div className="text-sm mt-0.5" style={{ color: THEME.textMuted }}>{fmt(prodRevenue(best.name))} revenue · {prodQty(best.name)} sold</div>
          </Card>
          <Card className="p-4" style={{ borderColor: THEME.danger, borderWidth: 2 }}>
            <div className="flex gap-2 items-center mb-1"><Icon name="alert" size={16} color={THEME.danger} /><span className="text-xs font-bold" style={{ color: THEME.danger }}>LEAST SELLING</span></div>
            <div className="font-bold" style={{ color: THEME.dark }}>{least.name}</div>
            <div className="text-sm mt-0.5" style={{ color: THEME.textMuted }}>{fmt(prodRevenue(least.name))} revenue · {prodQty(least.name)} sold</div>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add Product</h3>
          <div className="space-y-3">
            <Input label="Product Name" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="e.g. Chicken Biriyani" />
            <Input label="Selling Price (₹)" type="number" value={form.price} onChange={v => setForm(f => ({ ...f, price: v }))} />
            <Input label="Category" type="text" value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} placeholder="e.g. Biriyani, Starters" />
          </div>
          <div className="mt-4"><Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Product</Btn></div>
        </Card>

        <div className="lg:col-span-2">
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead style={{ background: THEME.creamDark }}>
                <tr>
                  {["Product", "Category", "Price", "Revenue", "Qty Sold", "Status", ""].map(h => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id} className="border-b" style={{ borderColor: THEME.border }}>
                    <td className="px-4 py-3 font-medium" style={{ color: THEME.dark }}>{p.name}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: THEME.textMuted }}>{p.category}</td>
                    <td className="px-4 py-3 font-semibold" style={{ color: THEME.saffron }}>{fmt(p.price)}</td>
                    <td className="px-4 py-3" style={{ color: THEME.dark }}>{fmt(prodRevenue(p.name))}</td>
                    <td className="px-4 py-3" style={{ color: THEME.textMuted }}>{prodQty(p.name)}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => setProducts(ps => ps.map(x => x.id === p.id ? { ...x, active: !x.active } : x))}>
                        <Badge color={p.active ? THEME.success : THEME.textMuted}>{p.active ? "Active" : "Hidden"}</Badge>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button onClick={() => setProducts(ps => ps.filter(x => x.id !== p.id))} style={{ color: THEME.danger, background: "none", border: "none", cursor: "pointer" }}>
                        <Icon name="trash" size={15} color={THEME.danger} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </div>
    </div>
  );
};

// ─── INVENTORY ────────────────────────────────────────────────────────────────
const InventoryPage = ({ inventory, setInventory }) => {
  const [form, setForm] = useState({ name: "", unit: "kg", opening: 0, purchased: 0, used: 0, minStock: 5 });

  useEffect(() => {
    if (inventory.length === 0) {
      setInventory(INVENTORY_ITEMS.map(i => ({ ...i, opening: 0, purchased: 0, used: 0 })));
    }
  }, []);

  const updateItem = (id, field, value) => {
    setInventory(inv => inv.map(i => i.id === id ? { ...i, [field]: Number(value) } : i));
  };

  const remaining = (item) => (item.opening || 0) + (item.purchased || 0) - (item.used || 0);
  const isLow = (item) => remaining(item) <= item.minStock;

  const handleAdd = () => {
    if (!form.name) return;
    setInventory(inv => [...inv, { ...form, id: genId(), opening: Number(form.opening), purchased: Number(form.purchased), used: Number(form.used) }]);
    setForm({ name: "", unit: "kg", opening: 0, purchased: 0, used: 0, minStock: 5 });
  };

  const lowItems = inventory.filter(isLow);

  return (
    <div className="space-y-6">
      <SectionHeader title="Inventory Management" sub="Track your raw materials and stock" />

      {lowItems.length > 0 && (
        <Card className="p-4" style={{ borderColor: THEME.danger, borderWidth: 2, background: THEME.danger + "08" }}>
          <div className="flex items-center gap-2 mb-2">
            <Icon name="alert" size={18} color={THEME.danger} />
            <span className="font-bold text-sm" style={{ color: THEME.danger }}>Low Stock Alert — {lowItems.length} item(s)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {lowItems.map(i => <Badge key={i.id} color={THEME.danger}>{i.name}: {remaining(i)} {i.unit}</Badge>)}
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: THEME.border }}>
          <h3 className="font-bold text-sm" style={{ color: THEME.dark }}>Stock Overview</h3>
          <div className="flex gap-2 text-xs" style={{ color: THEME.textMuted }}>
            <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, borderRadius: 9999, background: THEME.success, display: "inline-block" }} />Good Stock</span>
            <span className="flex items-center gap-1"><span style={{ width: 8, height: 8, borderRadius: 9999, background: THEME.danger, display: "inline-block" }} />Low Stock</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead style={{ background: THEME.creamDark }}>
              <tr>
                {["Item", "Unit", "Opening", "Purchased", "Used", "Remaining", "Min Stock", "Status"].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {inventory.map(item => {
                const rem = remaining(item);
                const low = isLow(item);
                return (
                  <tr key={item.id} className="border-b" style={{ borderColor: THEME.border, background: low ? THEME.danger + "06" : "white" }}>
                    <td className="px-4 py-3 font-medium" style={{ color: THEME.dark }}>{item.name}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: THEME.textMuted }}>{item.unit}</td>
                    {["opening", "purchased", "used"].map(f => (
                      <td key={f} className="px-4 py-2">
                        <input type="number" value={item[f] || 0} onChange={e => updateItem(item.id, f, e.target.value)}
                          className="w-16 rounded-lg border px-2 py-1 text-sm text-center outline-none"
                          style={{ borderColor: THEME.border, color: THEME.dark }} />
                      </td>
                    ))}
                    <td className="px-4 py-3 font-bold" style={{ color: low ? THEME.danger : THEME.success }}>{rem} {item.unit}</td>
                    <td className="px-4 py-2">
                      <input type="number" value={item.minStock || 0} onChange={e => updateItem(item.id, "minStock", e.target.value)}
                        className="w-14 rounded-lg border px-2 py-1 text-sm text-center outline-none"
                        style={{ borderColor: THEME.border, color: THEME.dark }} />
                    </td>
                    <td className="px-4 py-3"><Badge color={low ? THEME.danger : THEME.success}>{low ? "Low" : "OK"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add New Item</h3>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <Input label="Item Name" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
          <Input label="Unit" value={form.unit} onChange={v => setForm(f => ({ ...f, unit: v }))} placeholder="kg, L, nos…" />
          <Input label="Min Stock Alert" type="number" value={form.minStock} onChange={v => setForm(f => ({ ...f, minStock: v }))} />
        </div>
        <div className="mt-3"><Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Item</Btn></div>
      </Card>
    </div>
  );
};

// ─── EMPLOYEES ────────────────────────────────────────────────────────────────
const EmployeesPage = ({ employees, setEmployees }) => {
  const [form, setForm] = useState({ name: "", phone: "", role: "", salary: "", attendance: 0, salarypaid: false });

  const handleAdd = () => {
    if (!form.name) return;
    setEmployees(e => [...e, { ...form, id: genId(), salary: Number(form.salary), attendance: Number(form.attendance) }]);
    setForm({ name: "", phone: "", role: "", salary: "", attendance: 0, salarypaid: false });
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Employee Management" sub="Manage your team" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Add Employee</h3>
          <div className="space-y-3">
            <Input label="Name" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} />
            <Input label="Phone" value={form.phone} onChange={v => setForm(f => ({ ...f, phone: v }))} />
            <Input label="Role" type="select" value={form.role} onChange={v => setForm(f => ({ ...f, role: v }))} options={ROLES} />
            <Input label="Monthly Salary (₹)" type="number" value={form.salary} onChange={v => setForm(f => ({ ...f, salary: v }))} />
          </div>
          <div className="mt-4"><Btn onClick={handleAdd}><Icon name="plus" size={16} color="white" />Add Employee</Btn></div>
        </Card>

        <div className="lg:col-span-2 space-y-3">
          {employees.length === 0 ? (
            <Card className="p-10 text-center"><span style={{ color: THEME.textMuted }}>No employees added yet</span></Card>
          ) : employees.map(emp => (
            <Card key={emp.id} className="p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-sm" style={{ background: THEME.saffron }}>
                    {emp.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-semibold" style={{ color: THEME.dark }}>{emp.name}</div>
                    <div className="text-xs" style={{ color: THEME.textMuted }}>{emp.role} · {emp.phone}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs" style={{ color: THEME.textMuted }}>Salary</div>
                    <div className="font-bold" style={{ color: THEME.saffron }}>{fmt(emp.salary)}</div>
                  </div>
                  <button onClick={() => setEmployees(es => es.filter(x => x.id !== emp.id))} style={{ color: THEME.danger, background: "none", border: "none", cursor: "pointer" }}>
                    <Icon name="trash" size={15} color={THEME.danger} />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between mt-3 pt-3 border-t" style={{ borderColor: THEME.border }}>
                <div className="flex items-center gap-2">
                  <span className="text-xs" style={{ color: THEME.textMuted }}>Attendance this month:</span>
                  <input type="number" value={emp.attendance || 0}
                    onChange={e => setEmployees(es => es.map(x => x.id === emp.id ? { ...x, attendance: Number(e.target.value) } : x))}
                    className="w-12 border rounded-lg text-center text-sm px-1 py-0.5"
                    style={{ borderColor: THEME.border, color: THEME.dark }} /> days
                </div>
                <button onClick={() => setEmployees(es => es.map(x => x.id === emp.id ? { ...x, salarypaid: !x.salarypaid } : x))}>
                  <Badge color={emp.salarypaid ? THEME.success : THEME.danger}>{emp.salarypaid ? "Salary Paid ✓" : "Salary Pending"}</Badge>
                </button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
};

// ─── ANALYTICS ────────────────────────────────────────────────────────────────
const AnalyticsPage = ({ sales, expenses }) => {
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setMonth(d.getMonth() - (5 - i));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return {
      month: d.toLocaleDateString("en-IN", { month: "short" }),
      sales: sales.filter(s => s.date?.startsWith(key)).reduce((a, b) => a + b.total, 0),
      expenses: expenses.filter(e => e.date?.startsWith(key)).reduce((a, b) => a + b.amount, 0),
    };
  }).map(m => ({ ...m, profit: m.sales - m.expenses }));

  const prodMap = {};
  sales.forEach(s => { prodMap[s.product] = (prodMap[s.product] || 0) + s.total; });
  const topProds = Object.entries(prodMap).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 10);

  const payMap = {};
  sales.forEach(s => { payMap[s.payment] = (payMap[s.payment] || 0) + s.total; });
  const payData = Object.entries(payMap).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      <SectionHeader title="Analytics" sub="Deep dive into your business performance" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Monthly Sales vs Expenses</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={months}>
              <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <YAxis tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <Tooltip formatter={v => fmt(v)} />
              <Legend />
              <Bar dataKey="sales" fill={THEME.saffron} radius={[6, 6, 0, 0]} name="Sales" />
              <Bar dataKey="expenses" fill={THEME.burgundy} radius={[6, 6, 0, 0]} name="Expenses" />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Monthly Profit Trend</h3>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={months}>
              <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <YAxis tick={{ fontSize: 11, fill: THEME.textMuted }} />
              <Tooltip formatter={v => fmt(v)} />
              <Line type="monotone" dataKey="profit" stroke={THEME.success} strokeWidth={2} dot={{ fill: THEME.success }} name="Profit" />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Top 10 Products by Revenue</h3>
          {topProds.length === 0 ? (
            <div className="flex items-center justify-center h-48" style={{ color: THEME.textMuted }}>No data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={topProds} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke={THEME.border} />
                <XAxis type="number" tick={{ fontSize: 11, fill: THEME.textMuted }} />
                <YAxis dataKey="name" type="category" tick={{ fontSize: 10, fill: THEME.textMuted }} width={120} />
                <Tooltip formatter={v => fmt(v)} />
                <Bar dataKey="value" fill={THEME.saffron} radius={[0, 6, 6, 0]} name="Revenue" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Payment Method Split</h3>
          {payData.length === 0 ? (
            <div className="flex items-center justify-center h-48" style={{ color: THEME.textMuted }}>No data yet</div>
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={payData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}>
                  {payData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={v => fmt(v)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>
    </div>
  );
};

// ─── REPORTS ──────────────────────────────────────────────────────────────────
const ReportsPage = ({ sales, expenses, investments }) => {
  const [period, setPeriod] = useState("daily");
  const [filterDate, setFilterDate] = useState(today());

  const filterData = () => {
    const d = new Date(filterDate);
    const week = () => {
      const start = new Date(d); start.setDate(d.getDate() - d.getDay());
      const end = new Date(start); end.setDate(start.getDate() + 6);
      return [start.toISOString().split("T")[0], end.toISOString().split("T")[0]];
    };
    switch (period) {
      case "daily": return { s: sales.filter(x => x.date === filterDate), e: expenses.filter(x => x.date === filterDate) };
      case "weekly": { const [ws, we] = week(); return { s: sales.filter(x => x.date >= ws && x.date <= we), e: expenses.filter(x => x.date >= ws && x.date <= we) }; }
      case "monthly": return { s: sales.filter(x => x.date?.slice(0, 7) === filterDate.slice(0, 7)), e: expenses.filter(x => x.date?.slice(0, 7) === filterDate.slice(0, 7)) };
      case "yearly": return { s: sales.filter(x => x.date?.slice(0, 4) === filterDate.slice(0, 4)), e: expenses.filter(x => x.date?.slice(0, 4) === filterDate.slice(0, 4)) };
      default: return { s: sales, e: expenses };
    }
  };

  const { s: filtS, e: filtE } = filterData();
  const totalSales = filtS.reduce((a, b) => a + b.total, 0);
  const totalExp = filtE.reduce((a, b) => a + b.amount, 0);
  const profit = totalSales - totalExp;
  const totalInv = investments.reduce((a, b) => a + b.amount, 0);

  const exportCSV = () => {
    const rows = [
      ["Report Type", period],
      ["Date Filter", filterDate],
      [""],
      ["SALES"],
      ["Date", "Product", "Qty", "Price", "Total", "Payment"],
      ...filtS.map(s => [s.date, s.product, s.qty, s.price, s.total, s.payment]),
      [""],
      ["EXPENSES"],
      ["Date", "Category", "Amount", "Notes"],
      ...filtE.map(e => [e.date, e.category, e.amount, e.notes]),
      [""],
      ["SUMMARY"],
      ["Total Sales", totalSales],
      ["Total Expenses", totalExp],
      ["Profit", profit],
    ];
    const csv = rows.map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `kokkorokko-report-${period}-${filterDate}.csv`; a.click();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Reports"
        sub="Generate and export business reports"
        action={<Btn onClick={exportCSV} variant="secondary"><Icon name="download" size={15} color={THEME.saffron} />Export CSV</Btn>}
      />

      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <div className="text-xs font-semibold mb-1" style={{ color: THEME.textMuted }}>Period</div>
            <div className="flex rounded-xl border overflow-hidden" style={{ borderColor: THEME.border }}>
              {["daily", "weekly", "monthly", "yearly"].map(p => (
                <button key={p} onClick={() => setPeriod(p)}
                  className="px-3 py-2 text-xs font-semibold capitalize"
                  style={{ background: period === p ? THEME.saffron : "white", color: period === p ? "white" : THEME.textMuted, border: "none", cursor: "pointer" }}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <Input label="Reference Date" type="date" value={filterDate} onChange={setFilterDate} />
        </div>
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Sales" value={fmt(totalSales)} icon="sales" color={THEME.saffron} sub={`${filtS.length} orders`} />
        <StatCard label="Total Expenses" value={fmt(totalExp)} icon="expense" color={THEME.burgundy} />
        <StatCard label="Net Profit" value={fmt(profit)} icon="analytics" color={profit >= 0 ? THEME.success : THEME.danger} trend={profit >= 0 ? "up" : "down"} />
        <StatCard label="Investment" value={fmt(totalInv)} icon="investment" color={THEME.info} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="overflow-hidden">
          <div className="p-4 border-b" style={{ borderColor: THEME.border }}>
            <h3 className="font-bold text-sm" style={{ color: THEME.dark }}>Sales ({filtS.length} records)</h3>
          </div>
          <div className="overflow-y-auto" style={{ maxHeight: 300 }}>
            <table className="w-full text-xs">
              <thead style={{ background: THEME.creamDark, position: "sticky", top: 0 }}>
                <tr>
                  {["Date", "Product", "Qty", "Total", "Payment"].map(h => (
                    <th key={h} className="text-left px-3 py-2 font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtS.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-6" style={{ color: THEME.textMuted }}>No sales data</td></tr>
                ) : filtS.map(s => (
                  <tr key={s.id} className="border-b" style={{ borderColor: THEME.border }}>
                    <td className="px-3 py-2" style={{ color: THEME.textMuted }}>{s.date}</td>
                    <td className="px-3 py-2 font-medium" style={{ color: THEME.dark }}>{s.product}</td>
                    <td className="px-3 py-2" style={{ color: THEME.textMuted }}>{s.qty}</td>
                    <td className="px-3 py-2 font-semibold" style={{ color: THEME.saffron }}>{fmt(s.total)}</td>
                    <td className="px-3 py-2"><Badge color={THEME.info}>{s.payment}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="p-4 border-b" style={{ borderColor: THEME.border }}>
            <h3 className="font-bold text-sm" style={{ color: THEME.dark }}>Expenses ({filtE.length} records)</h3>
          </div>
          <div className="overflow-y-auto" style={{ maxHeight: 300 }}>
            <table className="w-full text-xs">
              <thead style={{ background: THEME.creamDark, position: "sticky", top: 0 }}>
                <tr>
                  {["Date", "Category", "Amount", "Notes"].map(h => (
                    <th key={h} className="text-left px-3 py-2 font-semibold" style={{ color: THEME.textMuted }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtE.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-6" style={{ color: THEME.textMuted }}>No expense data</td></tr>
                ) : filtE.map(e => (
                  <tr key={e.id} className="border-b" style={{ borderColor: THEME.border }}>
                    <td className="px-3 py-2" style={{ color: THEME.textMuted }}>{e.date}</td>
                    <td className="px-3 py-2"><Badge color={THEME.burgundy}>{e.category}</Badge></td>
                    <td className="px-3 py-2 font-semibold" style={{ color: THEME.burgundy }}>{fmt(e.amount)}</td>
                    <td className="px-3 py-2 text-xs" style={{ color: THEME.textMuted }}>{e.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};

// ─── SETTINGS ─────────────────────────────────────────────────────────────────
const SettingsPage = ({ settings, setSettings, sales, expenses, investments, products, employees, inventory }) => {
  const [logoPreview, setLogoPreview] = useState(settings.logoUrl || "");

  const handleLogo = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = ev.target.result;
      setLogoPreview(url);
      setSettings(s => ({ ...s, logoUrl: url }));
    };
    reader.readAsDataURL(file);
  };

  const handleBackup = () => {
    const data = { sales, expenses, investments, products, employees, inventory, settings };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `kokkorokko-backup-${today()}.json`; a.click();
  };

  return (
    <div className="space-y-6">
      <SectionHeader title="Settings" sub="Configure your restaurant details" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Restaurant Details</h3>
          <div className="space-y-3">
            <Input label="Restaurant Name" value={settings.name || ""} onChange={v => setSettings(s => ({ ...s, name: v }))} />
            <Input label="Address" value={settings.address || ""} onChange={v => setSettings(s => ({ ...s, address: v }))} />
            <Input label="Phone Number" value={settings.phone || ""} onChange={v => setSettings(s => ({ ...s, phone: v }))} />
            <Input label="GST Number" value={settings.gst || ""} onChange={v => setSettings(s => ({ ...s, gst: v }))} />
            <Input label="UPI ID" value={settings.upi || ""} onChange={v => setSettings(s => ({ ...s, upi: v }))} />
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>Logo Upload</h3>
          <div className="flex flex-col items-center gap-4">
            {logoPreview ? (
              <img src={logoPreview} alt="Logo" className="rounded-2xl object-cover" style={{ width: 120, height: 120 }} />
            ) : (
              <div className="rounded-2xl flex items-center justify-center" style={{ width: 120, height: 120, background: THEME.creamDark, border: `2px dashed ${THEME.border}` }}>
                <span style={{ color: THEME.textMuted, fontSize: 12 }}>No logo</span>
              </div>
            )}
            <label className="cursor-pointer">
              <input type="file" accept="image/*" onChange={handleLogo} className="hidden" />
              <Btn variant="secondary"><Icon name="plus" size={15} color={THEME.saffron} />Upload Logo</Btn>
            </label>
          </div>

          <div className="mt-6 pt-4 border-t" style={{ borderColor: THEME.border }}>
            <h4 className="font-bold text-sm mb-3" style={{ color: THEME.dark }}>Backup & Restore</h4>
            <div className="flex gap-2 flex-wrap">
              <Btn onClick={handleBackup} variant="secondary"><Icon name="download" size={15} color={THEME.saffron} />Backup Data</Btn>
            </div>
            <p className="text-xs mt-2" style={{ color: THEME.textMuted }}>Downloads a complete JSON backup of all your data</p>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="font-bold text-sm mb-4" style={{ color: THEME.dark }}>🚀 Coming Soon — Future Features</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {["Online Orders", "Swiggy Sales", "Zomato Sales", "WhatsApp Orders", "Table Booking", "Kitchen Order Tickets", "Barcode System", "Customer Loyalty", "SMS Notifications", "Inventory Alerts", "Printer Support", "Multi-branch"].map(f => (
            <div key={f} className="rounded-xl px-3 py-2 text-xs font-medium" style={{ background: THEME.creamDark, color: THEME.textMuted }}>
              🔜 {f}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [storageOk, setStorageOk] = useState(true);

  // Verify localStorage is actually writable (blocked in some private/iframe contexts)
  useEffect(() => {
    const ok = Storage.write("kb_healthcheck", { ok: true });
    setStorageOk(ok);
    if (ok) localStorage.removeItem("kb_healthcheck");
  }, []);

  const [sales, setSales] = usePersistedState("kb_sales", []);
  const [expenses, setExpenses] = usePersistedState("kb_expenses", []);
  const [investments, setInvestments] = usePersistedState("kb_investments", []);
  const [products, setProducts] = usePersistedState("kb_products", INITIAL_PRODUCTS);
  const [employees, setEmployees] = usePersistedState("kb_employees", []);
  const [inventory, setInventory] = usePersistedState("kb_inventory", []);
  const [settings, setSettings] = usePersistedState("kb_settings", {
    name: "Kokkorokko Biriyani",
    address: "Parangipettai, Tamil Nadu, India",
    phone: "",
    gst: "",
    upi: "",
    logoUrl: "",
  });

  const sidebarW = sidebarCollapsed ? 64 : 220;

  const renderPage = () => {
    const props = { sales, setSales, expenses, setExpenses, investments, setInvestments, products, setProducts, employees, setEmployees, inventory, setInventory, settings, setSettings };
    switch (page) {
      case "dashboard": return <DashboardHome {...props} />;
      case "sales": return <SalesPage {...props} />;
      case "expenses": return <ExpensesPage {...props} />;
      case "investment": return <InvestmentPage {...props} />;
      case "products": return <ProductsPage {...props} />;
      case "inventory": return <InventoryPage {...props} />;
      case "employees": return <EmployeesPage {...props} />;
      case "analytics": return <AnalyticsPage {...props} />;
      case "reports": return <ReportsPage {...props} />;
      case "settings": return <SettingsPage {...props} />;
      default: return <DashboardHome {...props} />;
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: THEME.cream, fontFamily: "'Inter', sans-serif" }}>
      <SaveToast />
      {!storageOk && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, zIndex: 9998,
          background: THEME.danger, color: "white",
          padding: "10px 20px", fontSize: 13, fontWeight: 600,
          display: "flex", alignItems: "center", gap: 8, justifyContent: "center",
        }}>
          <Icon name="alert" size={15} color="white" />
          Warning: localStorage is not available in this context. Data will NOT be saved after refresh.
        </div>
      )}
      {/* Desktop Sidebar */}
      <div className="hidden md:block">
        <Sidebar active={page} setActive={p => { setPage(p); }} logoUrl={settings.logoUrl} shopName={settings.name} collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed} />
      </div>

      {/* Mobile top nav */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 border-b sticky top-0 z-50" style={{ background: THEME.dark, borderColor: THEME.charcoal }}>
        <div className="flex items-center gap-2">
          <Logo logoUrl={settings.logoUrl} size={30} />
          <span style={{ color: THEME.saffron, fontWeight: 800, fontSize: 14 }}>{settings.name || "Kokkorokko"}</span>
        </div>
        <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} style={{ background: "none", border: "none", cursor: "pointer" }}>
          <Icon name={mobileMenuOpen ? "close" : "menu"} size={22} color="white" />
        </button>
      </div>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40" style={{ background: "rgba(0,0,0,0.5)" }} onClick={() => setMobileMenuOpen(false)}>
          <div style={{ width: 220, height: "100%", background: THEME.dark, position: "absolute", left: 0, top: 0 }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: "16px 12px", borderBottom: `1px solid ${THEME.charcoal}` }}>
              <div style={{ color: THEME.saffron, fontWeight: 800, fontSize: 15 }}>{settings.name}</div>
            </div>
            <nav style={{ padding: "12px 8px" }}>
              {NAV.map(n => (
                <button key={n.id} onClick={() => { setPage(n.id); setMobileMenuOpen(false); }}
                  style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, border: "none", cursor: "pointer", width: "100%", background: page === n.id ? THEME.saffron : "transparent", color: page === n.id ? "white" : THEME.textMuted, marginBottom: 2 }}>
                  <Icon name={n.icon} size={17} color={page === n.id ? "white" : THEME.textMuted} />
                  <span style={{ fontSize: 13, fontWeight: page === n.id ? 700 : 500 }}>{n.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main content */}
      <main style={{ marginLeft: sidebarW, padding: "28px 24px", minHeight: "100vh", transition: "margin-left 0.2s" }} className="hidden md:block">
        {renderPage()}
      </main>
      <main className="md:hidden" style={{ padding: "20px 16px", minHeight: "100vh" }}>
        {renderPage()}
      </main>
    </div>
  );
}

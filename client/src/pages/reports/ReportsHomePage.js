import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useAuthStore } from "../../stores/auth";
const reportCards = [
    { to: "/app/reports/daily-sales", title: "Daily sales", description: "Day-by-day sales, modes, and peaks." },
    { to: "/app/reports/payment-received", title: "Payment received", description: "Every payment in the date range." },
    { to: "/app/reports/daily-payments", title: "Daily payments", description: "Payment mix over time by mode." },
    { to: "/app/reports/product-wise", title: "Product wise", description: "Items and categories performance." },
    { to: "/app/reports/taxes", title: "Taxes", description: "GST by slab for filing support." },
    { to: "/app/reports/invoices", title: "Invoices", description: "Invoice list with filters and export." },
    { to: "/app/reports/shift", title: "Shift report", description: "Per-shift sales, cash, and tips." },
    { to: "/app/reports/expenses", title: "Expenses", description: "Petty cash and spending by category." },
    { to: "/app/reports/staff-tips", title: "Staff tips", description: "Attributed vs pooled tips by team member." },
    { to: "/app/reports/staff-commission", title: "Staff commission", description: "Sales and commission side by side." },
    { to: "/app/reports/waste", title: "Wastage", description: "Costly waste by item, reason, and day." },
    { to: "/app/reports/recipe-costing", title: "Recipe costing", description: "Margins for items with a BOM." },
    { to: "/app/reports/customers", title: "Customers", description: "Spend, loyalty, and retention signals." },
    {
        to: "/app/reports/multi-outlet",
        title: "Multi-outlet",
        description: "Compare all locations — owners only.",
        ownerOnly: true,
    },
];
function ReportCard({ item }) {
    const navigate = useNavigate();
    return (_jsxs(Card, { className: "flex h-full flex-col p-5 shadow-soft", children: [_jsx("h2", { className: "text-heading font-semibold text-primary", children: item.title }), _jsx("p", { className: "mt-2 flex-1 text-body text-muted", children: item.description }), _jsx("div", { className: "mt-4", children: _jsx(Button, { type: "button", variant: "secondary", size: "sm", onClick: () => navigate(item.to), children: "View" }) })] }));
}
export function ReportsHomePage() {
    const role = useAuthStore((s) => s.user?.role);
    const visible = reportCards.filter((c) => !c.ownerOnly || role === "owner");
    return (_jsxs("div", { className: "mx-auto w-full max-w-6xl", children: [_jsxs("header", { className: "mb-6", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Reports" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Operational and financial summaries for your outlet. Pick a report to explore." })] }), _jsx("div", { className: "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3", children: visible.map((item) => (_jsx(ReportCard, { item: item }, item.to))) })] }));
}

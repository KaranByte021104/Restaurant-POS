import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect } from "react";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppShell } from "./components/AppShell";
import { SettingsLayout } from "./components/settings/SettingsLayout";
import { HomeRedirect } from "./pages/HomeRedirect";
import { OnboardingWizard } from "./pages/onboarding/OnboardingWizard";
import { LoginPage } from "./pages/LoginPage";
import { PinLoginPage } from "./pages/PinLoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ReportsLayout } from "./pages/reports/ReportsLayout";
import { ReportsHomePage } from "./pages/reports/ReportsHomePage";
import { DailySalesReportPage } from "./pages/reports/DailySalesReportPage";
import { PaymentReceivedReportPage } from "./pages/reports/PaymentReceivedReportPage";
import { DailyPaymentsReportPage } from "./pages/reports/DailyPaymentsReportPage";
import { ProductWiseReportPage } from "./pages/reports/ProductWiseReportPage";
import { TaxesReportPage } from "./pages/reports/TaxesReportPage";
import { InvoicesReportPage } from "./pages/reports/InvoicesReportPage";
import { ShiftReportPage } from "./pages/reports/ShiftReportPage";
import { ExpensesReportPage } from "./pages/reports/ExpensesReportPage";
import { StaffTipsReportPage } from "./pages/reports/StaffTipsReportPage";
import { StaffCommissionReportPage } from "./pages/reports/StaffCommissionReportPage";
import { WasteReportPage } from "./pages/reports/WasteReportPage";
import { RecipeCostingReportPage } from "./pages/reports/RecipeCostingReportPage";
import { CustomersReportPage } from "./pages/reports/CustomersReportPage";
import { MultiOutletReportPage } from "./pages/reports/MultiOutletReportPage";
import { AddonsPage } from "./pages/products/AddonsPage";
import { CategoriesPage } from "./pages/products/CategoriesPage";
import { ProductsPage } from "./pages/products/ProductsPage";
import { AdditionalChargesSettingsPage } from "./pages/settings/AdditionalChargesSettingsPage";
import { CustomFieldsSettingsPage } from "./pages/settings/CustomFieldsSettingsPage";
import { OutletsSettingsPage } from "./pages/settings/OutletsSettingsPage";
import { PermissionsSettingsPage } from "./pages/settings/PermissionsSettingsPage";
import { PreferencesSettingsPage } from "./pages/settings/PreferencesSettingsPage";
import { PromoRulesSettingsPage } from "./pages/settings/PromoRulesSettingsPage";
import { RegistersSettingsPage } from "./pages/settings/RegistersSettingsPage";
import { ShopSettingsPage } from "./pages/settings/ShopSettingsPage";
import { StaffSettingsPage } from "./pages/settings/StaffSettingsPage";
import { TaxesSettingsPage } from "./pages/settings/TaxesSettingsPage";
import { TablesSettingsPage } from "./pages/settings/TablesSettingsPage";
import { ActiveOrdersPage } from "./pages/orders/ActiveOrdersPage";
import { FloorPlanPage } from "./pages/orders/FloorPlanPage";
import { BillPage } from "./pages/orders/BillPage";
import { ReceiptsPage } from "./pages/receipts/ReceiptsPage";
import { OrderPage } from "./pages/orders/OrderPage";
import { KitchenPage } from "./pages/kitchen/KitchenPage";
import { InventoryLayout } from "./pages/inventory/InventoryLayout";
import { InventoryItemsPage } from "./pages/inventory/InventoryItemsPage";
import { InventoryMovementsPage } from "./pages/inventory/InventoryMovementsPage";
import { InventoryRecipeCostingPage } from "./pages/inventory/InventoryRecipeCostingPage";
import { InventoryWastagePage } from "./pages/inventory/InventoryWastagePage";
import { InventorySuppliersPage } from "./pages/inventory/InventorySuppliersPage";
import { InventoryPurchaseOrdersPage } from "./pages/inventory/InventoryPurchaseOrdersPage";
import { InventoryPettyCashPage } from "./pages/inventory/InventoryPettyCashPage";
import { ReservationsPage } from "./pages/reservations/ReservationsPage";
import { CustomersPage } from "./pages/customers/CustomersPage";
import { SetupPage } from "./pages/SetupPage";
export function App() {
    useEffect(() => {
        if (typeof window === "undefined" || !window.electron?.getApiUrl)
            return;
        void window.electron.getApiUrl().then((url) => {
            const normalized = (url ?? "").trim().replace(/\/$/, "");
            if (!normalized)
                return;
            if (localStorage.getItem("pos:api-url") !== normalized) {
                localStorage.setItem("pos:api-url", normalized);
            }
        });
    }, []);
    return (_jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsx(HomeRedirect, {}) }), _jsx(Route, { path: "/onboarding/*", element: _jsx(OnboardingWizard, {}) }), _jsx(Route, { path: "/setup", element: _jsx(SetupPage, {}) }), _jsx(Route, { path: "/login", element: _jsx(LoginPage, {}) }), _jsx(Route, { path: "/pin", element: _jsx(PinLoginPage, {}) }), _jsx(Route, { path: "/kitchen/*", element: _jsx(KitchenPage, {}) }), _jsxs(Route, { path: "/app", element: _jsx(ProtectedRoute, { children: _jsx(AppShell, {}) }), children: [_jsx(Route, { index: true, element: _jsx(Navigate, { to: "dashboard", replace: true }) }), _jsx(Route, { path: "dashboard", element: _jsx(DashboardPage, {}) }), _jsx(Route, { path: "orders", element: _jsx(FloorPlanPage, {}) }), _jsx(Route, { path: "orders/active", element: _jsx(ActiveOrdersPage, {}) }), _jsx(Route, { path: "orders/new", element: _jsx(OrderPage, {}) }), _jsx(Route, { path: "orders/new/bill", element: _jsx(Navigate, { to: "/app/orders/new", replace: true }) }), _jsx(Route, { path: "orders/:orderId/bill", element: _jsx(BillPage, {}) }), _jsx(Route, { path: "orders/:orderId", element: _jsx(OrderPage, {}) }), _jsx(Route, { path: "receipts", element: _jsx(ReceiptsPage, {}) }), _jsxs(Route, { path: "inventory", element: _jsx(InventoryLayout, {}), children: [_jsx(Route, { index: true, element: _jsx(InventoryItemsPage, {}) }), _jsx(Route, { path: "movements", element: _jsx(InventoryMovementsPage, {}) }), _jsx(Route, { path: "wastage", element: _jsx(InventoryWastagePage, {}) }), _jsx(Route, { path: "recipe-costing", element: _jsx(InventoryRecipeCostingPage, {}) }), _jsx(Route, { path: "suppliers", element: _jsx(InventorySuppliersPage, {}) }), _jsx(Route, { path: "purchase-orders", element: _jsx(InventoryPurchaseOrdersPage, {}) }), _jsx(Route, { path: "petty-cash", element: _jsx(InventoryPettyCashPage, {}) })] }), _jsx(Route, { path: "reservations", element: _jsx(ReservationsPage, {}) }), _jsx(Route, { path: "customers", element: _jsx(CustomersPage, {}) }), _jsxs(Route, { path: "reports", element: _jsx(ReportsLayout, {}), children: [_jsx(Route, { index: true, element: _jsx(ReportsHomePage, {}) }), _jsx(Route, { path: "daily-sales", element: _jsx(DailySalesReportPage, {}) }), _jsx(Route, { path: "payment-received", element: _jsx(PaymentReceivedReportPage, {}) }), _jsx(Route, { path: "daily-payments", element: _jsx(DailyPaymentsReportPage, {}) }), _jsx(Route, { path: "product-wise", element: _jsx(ProductWiseReportPage, {}) }), _jsx(Route, { path: "taxes", element: _jsx(TaxesReportPage, {}) }), _jsx(Route, { path: "invoices", element: _jsx(InvoicesReportPage, {}) }), _jsx(Route, { path: "shift", element: _jsx(ShiftReportPage, {}) }), _jsx(Route, { path: "expenses", element: _jsx(ExpensesReportPage, {}) }), _jsx(Route, { path: "staff-tips", element: _jsx(StaffTipsReportPage, {}) }), _jsx(Route, { path: "staff-commission", element: _jsx(StaffCommissionReportPage, {}) }), _jsx(Route, { path: "waste", element: _jsx(WasteReportPage, {}) }), _jsx(Route, { path: "recipe-costing", element: _jsx(RecipeCostingReportPage, {}) }), _jsx(Route, { path: "customers", element: _jsx(CustomersReportPage, {}) }), _jsx(Route, { path: "multi-outlet", element: _jsx(MultiOutletReportPage, {}) })] }), _jsx(Route, { path: "products", element: _jsx(ProductsPage, {}) }), _jsx(Route, { path: "products/categories", element: _jsx(CategoriesPage, {}) }), _jsx(Route, { path: "products/addons", element: _jsx(AddonsPage, {}) }), _jsxs(Route, { path: "settings", element: _jsx(SettingsLayout, {}), children: [_jsx(Route, { index: true, element: _jsx(Navigate, { to: "shop", replace: true }) }), _jsx(Route, { path: "shop", element: _jsx(ShopSettingsPage, {}) }), _jsx(Route, { path: "outlets", element: _jsx(OutletsSettingsPage, {}) }), _jsx(Route, { path: "registers", element: _jsx(RegistersSettingsPage, {}) }), _jsx(Route, { path: "taxes", element: _jsx(TaxesSettingsPage, {}) }), _jsx(Route, { path: "staff", element: _jsx(StaffSettingsPage, {}) }), _jsx(Route, { path: "additional-charges", element: _jsx(AdditionalChargesSettingsPage, {}) }), _jsx(Route, { path: "promo-rules", element: _jsx(PromoRulesSettingsPage, {}) }), _jsx(Route, { path: "custom-fields", element: _jsx(CustomFieldsSettingsPage, {}) }), _jsx(Route, { path: "preferences", element: _jsx(PreferencesSettingsPage, {}) }), _jsx(Route, { path: "permissions", element: _jsx(PermissionsSettingsPage, {}) }), _jsx(Route, { path: "tables", element: _jsx(TablesSettingsPage, {}) })] })] }), _jsx(Route, { path: "*", element: _jsx(Navigate, { to: "/", replace: true }) })] }));
}

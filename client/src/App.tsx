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
    if (typeof window === "undefined" || !window.electron?.getApiUrl) return;
    void window.electron.getApiUrl().then((url) => {
      const normalized = (url ?? "").trim().replace(/\/$/, "");
      if (!normalized) return;
      if (localStorage.getItem("pos:api-url") !== normalized) {
        localStorage.setItem("pos:api-url", normalized);
      }
    });
  }, []);

  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/onboarding/*" element={<OnboardingWizard />} />
      <Route path="/setup" element={<SetupPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/pin" element={<PinLoginPage />} />
      <Route path="/kitchen/*" element={<KitchenPage />} />

      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="orders" element={<FloorPlanPage />} />
        <Route path="orders/active" element={<ActiveOrdersPage />} />
        <Route path="orders/new" element={<OrderPage />} />
        <Route path="orders/new/bill" element={<Navigate to="/app/orders/new" replace />} />
        <Route path="orders/:orderId/bill" element={<BillPage />} />
        <Route path="orders/:orderId" element={<OrderPage />} />
        <Route path="receipts" element={<ReceiptsPage />} />
        <Route path="inventory" element={<InventoryLayout />}>
          <Route index element={<InventoryItemsPage />} />
          <Route path="movements" element={<InventoryMovementsPage />} />
          <Route path="wastage" element={<InventoryWastagePage />} />
          <Route path="recipe-costing" element={<InventoryRecipeCostingPage />} />
          <Route path="suppliers" element={<InventorySuppliersPage />} />
          <Route path="purchase-orders" element={<InventoryPurchaseOrdersPage />} />
          <Route path="petty-cash" element={<InventoryPettyCashPage />} />
        </Route>
        <Route path="reservations" element={<ReservationsPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="reports" element={<ReportsLayout />}>
          <Route index element={<ReportsHomePage />} />
          <Route path="daily-sales" element={<DailySalesReportPage />} />
          <Route path="payment-received" element={<PaymentReceivedReportPage />} />
          <Route path="daily-payments" element={<DailyPaymentsReportPage />} />
          <Route path="product-wise" element={<ProductWiseReportPage />} />
          <Route path="taxes" element={<TaxesReportPage />} />
          <Route path="invoices" element={<InvoicesReportPage />} />
          <Route path="shift" element={<ShiftReportPage />} />
          <Route path="expenses" element={<ExpensesReportPage />} />
          <Route path="staff-tips" element={<StaffTipsReportPage />} />
          <Route path="staff-commission" element={<StaffCommissionReportPage />} />
          <Route path="waste" element={<WasteReportPage />} />
          <Route path="recipe-costing" element={<RecipeCostingReportPage />} />
          <Route path="customers" element={<CustomersReportPage />} />
          <Route path="multi-outlet" element={<MultiOutletReportPage />} />
        </Route>
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/categories" element={<CategoriesPage />} />
        <Route path="products/addons" element={<AddonsPage />} />
        <Route path="settings" element={<SettingsLayout />}>
          <Route index element={<Navigate to="shop" replace />} />
          <Route path="shop" element={<ShopSettingsPage />} />
          <Route path="outlets" element={<OutletsSettingsPage />} />
          <Route path="registers" element={<RegistersSettingsPage />} />
          <Route path="taxes" element={<TaxesSettingsPage />} />
          <Route path="staff" element={<StaffSettingsPage />} />
          <Route path="additional-charges" element={<AdditionalChargesSettingsPage />} />
          <Route path="promo-rules" element={<PromoRulesSettingsPage />} />
          <Route path="custom-fields" element={<CustomFieldsSettingsPage />} />
          <Route path="preferences" element={<PreferencesSettingsPage />} />
          <Route path="permissions" element={<PermissionsSettingsPage />} />
          <Route path="tables" element={<TablesSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

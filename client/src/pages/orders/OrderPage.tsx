import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMatch, useNavigate, useLocation, useParams } from "react-router-dom";
import { z } from "zod";
import { MoreVertical, ShoppingCart } from "lucide-react";
import { CancelOrderModal } from "../../components/orders/CancelOrderModal";
import { ItemCustomisationSheet } from "../../components/orders/ItemCustomisationSheet";
import { MergeOrdersModal } from "../../components/orders/MergeOrdersModal";
import { SplitOrderSlideOver } from "../../components/orders/SplitOrderSlideOver";
import { BottomSheet } from "../../components/ui/BottomSheet";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Divider } from "../../components/ui/Divider";
import { DropdownMenu } from "../../components/ui/DropdownMenu";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";
import { Toggle } from "../../components/ui/Toggle";
import { usePermission } from "../../hooks/usePermission";
import { useKotPrinting } from "../../hooks/useKotPrinting";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { cn } from "../../lib/cn";
import { menuItemImageSrc } from "../../lib/menuImageSrc";
import { descendantCategoryIds, type CategoryTreeNode } from "../../lib/menuTree";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { autoPrintNewKitchenTickets } from "../../lib/kotAutoPrint";
import { formatCurrency } from "../../lib/format";
import { useCartStore, type CartLine } from "../../stores/cart";
import { useAuthStore } from "../../stores/auth";
import { useEffectiveOutletId } from "../../hooks/useEffectiveOutletId";
import type {
  CreateOrderPayload,
  OrderDetailResponse,
  OrderServiceMode,
  OrderWriteResponse,
  PromoAppliedSummary,
} from "../../types/orders";
import type { MenuItemDetailPos } from "../../types/menu-pos";
import { menuItemNeedsCustomisation } from "../../types/menu-pos";

type MenuItemRow = {
  id: string;
  categoryId: string;
  name: string;
  imageUrl?: string | null;
  basePrice: number;
  isVeg: boolean;
  /** Menu availability toggle (not the same as schedule / “available now”). */
  isAvailable: boolean;
  isAvailableNow: boolean;
  variants: Array<{ id: string; name: string; price: number }>;
};

type StaffPickablePromoRow = {
  id: string;
  name: string;
  discountType: "percentage" | "flat";
  discountValue: number;
  appliesTo: string;
  applyMode?: "per_line" | "order_once";
};

function promoAppliesToLabel(appliesTo: string) {
  if (appliesTo === "all_items") return "Applies to all menu items.";
  if (appliesTo === "category") return "Applies to selected categories.";
  return "Applies to specific menu items.";
}

function promoApplyModeExplain(mode: StaffPickablePromoRow["applyMode"]) {
  return mode === "per_line"
    ? "Computes a discount on each matching line (several discount rows on the bill)."
    : "One discount on the combined eligible subtotal (single row on the bill).";
}

const STAFF_PROMO_PICK_EDITABLE_STATUSES = new Set([
  "created",
  "sent_to_kitchen",
  "preparing",
  "ready",
  "served",
]);

type OutletCustomFieldRow = {
  id: string;
  label: string;
  fieldType: "text" | "number" | "boolean" | "select";
  isRequired: boolean;
  appliesTo: "all" | "dine_in" | "takeaway" | "delivery";
  options: string[] | null;
  isActive: boolean;
};

function customFieldApplies(f: Pick<OutletCustomFieldRow, "appliesTo" | "isActive">, mode: OrderServiceMode) {
  if (!f.isActive) return false;
  if (f.appliesTo === "all") return true;
  return f.appliesTo === mode;
}

type OrderNavState = {
  serviceMode?: "dine_in" | "takeaway" | "delivery";
  tableId?: string | null;
  tableName?: string | null;
  replaceCart?: boolean;
  reservationGuestName?: string;
  reservationPartySize?: number;
};

function useNarrowViewport() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const fn = () => setNarrow(mq.matches);
    mq.addEventListener("change", fn);
    fn();
    return () => mq.removeEventListener("change", fn);
  }, []);
  return narrow;
}

function useCartHydrated() {
  const [ok, setOk] = useState(() => useCartStore.persist.hasHydrated());
  useEffect(() => {
    if (useCartStore.persist.hasHydrated()) setOk(true);
    const done = useCartStore.persist.onFinishHydration(() => setOk(true));
    return done;
  }, []);
  return ok;
}

export function OrderPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ orderId: string }>();
  const matchNew = useMatch({ path: "/app/orders/new", end: true });
  const isNew = Boolean(matchNew);
  const orderIdParam = isNew ? null : params.orderId ?? null;
  const orderIdParamValid = useMemo(
    () => (orderIdParam ? z.string().uuid().safeParse(orderIdParam).success : false),
    [orderIdParam],
  );

  const outletId = useEffectiveOutletId();
  const staffName = useAuthStore((s) => s.user?.name ?? "Staff");
  const canTakeOrders = usePermission("canTakeOrders");
  const canOpenShift = usePermission("canOpenShift");
  const queryClient = useQueryClient();
  const narrow = useNarrowViewport();
  const hydrated = useCartHydrated();

  const serviceMode = useCartStore((s) => s.serviceMode);
  const tableId = useCartStore((s) => s.tableId);
  const tableName = useCartStore((s) => s.tableName);
  const items = useCartStore((s) => s.items);
  const pendingItems = useCartStore((s) => s.pendingItems);
  const resetNewOrder = useCartStore((s) => s.resetNewOrder);
  const setExistingOrderContext = useCartStore((s) => s.setExistingOrderContext);
  const clearSession = useCartStore((s) => s.clearSession);
  const addLine = useCartStore((s) => s.addLine);
  const incrementLine = useCartStore((s) => s.incrementLine);
  const removeLine = useCartStore((s) => s.removeLine);
  const setLineNotes = useCartStore((s) => s.setLineNotes);
  const clearPendingItems = useCartStore((s) => s.clearPendingItems);
  const customFieldValues = useCartStore((s) => s.customFieldValues);
  const setCustomFieldValue = useCartStore((s) => s.setCustomFieldValue);
  const removeCustomFieldValue = useCartStore((s) => s.removeCustomFieldValue);
  const staffPromoPickIds = useCartStore((s) => s.staffPromoPickIds);

  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [customise, setCustomise] = useState<MenuItemDetailPos | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [dupState, setDupState] = useState<{
    orderId: string;
    promoApplied?: PromoAppliedSummary[];
  } | null>(null);
  const [promoBannerLines, setPromoBannerLines] = useState<string[] | null>(null);
  const promoTimerRef = useRef<number | null>(null);
  const promoPendingNavRef = useRef(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [cancelOpen, setCancelOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [reservationContext, setReservationContext] = useState<{ guestName: string; partySize: number } | null>(null);

  const shiftQuery = useQuery({
    queryKey: queryKeys.shifts.current,
    queryFn: async () => {
      const res = await api.get<unknown>("/shifts/current");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders),
    retry: false,
  });

  const shiftOpen = shiftQuery.isSuccess && shiftQuery.data !== null;

  useEffect(() => {
    if (!hydrated || !isNew) return;
    const st = (location.state ?? {}) as OrderNavState;
    if (st.replaceCart) {
      if (st.reservationGuestName && typeof st.reservationPartySize === "number") {
        setReservationContext({ guestName: st.reservationGuestName, partySize: st.reservationPartySize });
      } else {
        setReservationContext(null);
      }
      resetNewOrder({
        serviceMode: st.serviceMode ?? "dine_in",
        tableId: st.tableId ?? null,
        tableName: st.tableName ?? null,
      });
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [hydrated, isNew, location.state, location.pathname, navigate, resetNewOrder]);

  const prevOrderRouteId = useRef<string | null>(null);
  useEffect(() => {
    if (isNew) prevOrderRouteId.current = null;
  }, [isNew]);

  useEffect(() => {
    if (!hydrated || isNew || !orderIdParam) return;
    if (prevOrderRouteId.current === orderIdParam) return;
    prevOrderRouteId.current = orderIdParam;
    setExistingOrderContext(orderIdParam);
  }, [hydrated, isNew, orderIdParam, setExistingOrderContext]);

  const categoriesQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.categories(outletId) : ["menu", "categories", "none"],
    queryFn: async () => {
      const res = await api.get<CategoryTreeNode[]>("/menu/categories");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders),
  });

  const itemsQuery = useQuery({
    queryKey: outletId ? queryKeys.menu.items(outletId) : ["menu", "items", "none"],
    queryFn: async () => {
      const res = await api.get<MenuItemRow[]>("/menu/items");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders),
  });

  const customFieldsQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.customFields(outletId) : ["customFields", "none"],
    queryFn: async () => {
      const res = await api.get<OutletCustomFieldRow[]>("/settings/custom-fields");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders),
  });

  const orderDetailQuery = useQuery({
    queryKey: orderIdParam ? queryKeys.orders.detail(orderIdParam) : ["orders", "detail", "none"],
    queryFn: async () => {
      const res = await api.get<OrderDetailResponse>(`/orders/${orderIdParam}`);
      return res.data;
    },
    enabled: Boolean(orderIdParam && orderIdParamValid && canTakeOrders),
  });

  const prefsQuery = useQuery({
    queryKey: outletId ? queryKeys.settings.preferences.detail(outletId) : ["settings", "preferences", "none"],
    queryFn: async () => {
      const res = await api.get<{ enableKot: boolean }>("/settings/preferences");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders),
  });

  const enableKotPref = prefsQuery.data?.enableKot ?? false;
  const { printKitchenOrder, printingKitchenOrderId } = useKotPrinting();
  const kotIdsBeforeFireRef = useRef<Set<string>>(new Set());

  const orderDetail = orderDetailQuery.data;

  const latestKitchenTicketId = useMemo(() => {
    const list = orderDetail?.kitchenTickets ?? [];
    if (list.length === 0) return null;
    const sorted = [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return sorted[0]?.id ?? null;
  }, [orderDetail?.kitchenTickets]);

  const canEditStaffPromos = useMemo(() => {
    if (isNew) return true;
    if (!orderDetail) return false;
    return STAFF_PROMO_PICK_EDITABLE_STATUSES.has(orderDetail.status);
  }, [isNew, orderDetail]);

  const staffPickableQuery = useQuery({
    queryKey: outletId ? queryKeys.orders.staffPickablePromos(outletId) : ["orders", "staffPickablePromos", "none"],
    queryFn: async () => {
      const res = await api.get<StaffPickablePromoRow[]>("/orders/staff-pickable-promos");
      return res.data;
    },
    enabled: Boolean(outletId && canTakeOrders && canEditStaffPromos),
  });

  const filteredMenu = useMemo(() => {
    let rows = itemsQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
    if (categoryFilter && categoriesQuery.data) {
      const root = categoriesQuery.data.find((c) => c.id === categoryFilter);
      if (root) {
        const ids = descendantCategoryIds(root);
        rows = rows.filter((r) => ids.has(r.categoryId));
      }
    }
    return rows;
  }, [itemsQuery.data, search, categoryFilter, categoriesQuery.data]);

  const applicableCustomFields = useMemo(() => {
    const rows = customFieldsQuery.data ?? [];
    return rows.filter((f) => customFieldApplies(f, serviceMode));
  }, [customFieldsQuery.data, serviceMode]);

  useEffect(() => {
    if (!isNew) return;
    const rows = customFieldsQuery.data;
    if (!rows) return;
    for (const f of rows) {
      if (f.fieldType !== "boolean" || !f.isActive) continue;
      if (!customFieldApplies(f, serviceMode)) continue;
      if (!(f.id in useCartStore.getState().customFieldValues)) {
        setCustomFieldValue(f.id, false);
      }
    }
  }, [customFieldsQuery.data, isNew, serviceMode, setCustomFieldValue]);

  const customFieldsBlocked = useMemo(() => {
    if (!isNew) return false;
    for (const f of applicableCustomFields) {
      if (!f.isRequired) continue;
      const v = customFieldValues[f.id];
      if (f.fieldType === "text") {
        if (typeof v !== "string" || !v.trim()) return true;
      } else if (f.fieldType === "number") {
        if (typeof v !== "number" || !Number.isFinite(v)) return true;
      } else if (f.fieldType === "select") {
        if (typeof v !== "string" || !v.trim()) return true;
      } else if (f.fieldType === "boolean") {
        if (typeof v !== "boolean") return true;
      }
    }
    return false;
  }, [isNew, applicableCustomFields, customFieldValues]);

  const rootCategories = categoriesQuery.data ?? [];

  const localLines = isNew ? items : pendingItems;
  const localCount = localLines.reduce((s, l) => s + l.quantity, 0);

  useEffect(() => {
    if (narrow && localCount > 0) setMobileCartOpen(true);
  }, [narrow, localCount]);

  useEffect(() => {
    return () => {
      if (promoTimerRef.current != null) {
        window.clearTimeout(promoTimerRef.current);
        promoTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!orderDetail || isNew) return;
    useCartStore.setState({
      serviceMode: orderDetail.serviceMode,
      tableId: orderDetail.table?.id ?? null,
      tableName: orderDetail.table?.name ?? null,
    });
  }, [orderDetail, isNew]);

  useEffect(() => {
    if (!orderDetail || isNew) return;
    useCartStore.setState({ staffPromoPickIds: [...(orderDetail.staffPromoPickIds ?? [])] });
  }, [isNew, orderDetail?.id, orderDetail?.updatedAt]);

  const orderItems = Array.isArray(orderDetail?.items) ? orderDetail.items : [];
  const serverLocked = orderItems.filter((i) => i.kdsStatus !== "pending");
  const serverEditable = orderItems.filter((i) => i.kdsStatus === "pending");

  const displaySubtotal = useMemo(() => {
    const localSum = localLines.reduce((s, l) => s + l.unitPriceSnapshot * l.quantity, 0);
    if (!isNew && orderDetail) return orderDetail.subtotal + localSum;
    return localSum;
  }, [isNew, orderDetail, localLines]);

  const handleItemTap = async (row: MenuItemRow) => {
    if (!row.isAvailable) {
      emitToast("This item is off the menu.", "info");
      return;
    }
    if (!row.isAvailableNow) {
      emitToast("Outside usual hours — you can still add this item.", "info");
    }
    try {
      const res = await api.get<MenuItemDetailPos>(`/menu/items/${row.id}`);
      const d = res.data;
      const onMenu = d.isAvailable !== false;
      if (!onMenu) {
        emitToast("This item is off the menu.", "info");
        return;
      }
      if (!menuItemNeedsCustomisation(d)) {
        const unit = d.variants[0] ? d.variants[0]!.price : d.basePrice;
        const vid = d.variants[0]?.id ?? null;
        addLine({
          menuItemId: row.id,
          name: row.name,
          variantId: vid,
          variantName: d.variants[0]?.name ?? null,
          addonSummary: "",
          unitPriceSnapshot: unit,
          addons: [],
          quantity: 1,
          notes: null,
          course: null,
        });
        return;
      }
      setCustomise(d);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const createOrderMutation = useMutation({
    mutationFn: async (body: CreateOrderPayload) => {
      const res = await api.post<OrderWriteResponse & { warning?: string }>("/orders", body);
      return res.data;
    },
  });

  const kotMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/orders/${id}/status`, { status: "sent_to_kitchen" });
    },
  });

  const addItemsMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      items: CreateOrderPayload["items"];
      staffSelectedPromoRuleIds?: string[];
    }) => {
      const res = await api.post<OrderWriteResponse>(`/orders/${payload.id}/items`, {
        items: payload.items,
        ...(payload.staffSelectedPromoRuleIds !== undefined
          ? { staffSelectedPromoRuleIds: payload.staffSelectedPromoRuleIds }
          : {}),
      });
      return res.data;
    },
  });

  const patchServerLineMutation = useMutation({
    mutationFn: async (p: { orderId: string; itemId: string; quantity?: number; notes?: string | null }) => {
      await api.patch(`/orders/${p.orderId}/items/${p.itemId}`, { quantity: p.quantity, notes: p.notes });
    },
  });

  const deleteServerLineMutation = useMutation({
    mutationFn: async (p: { orderId: string; itemId: string }) => {
      await api.delete(`/orders/${p.orderId}/items/${p.itemId}`, {
        data: { reason: "Removed from order screen" },
      });
    },
  });

  const saveExitMutation = useMutation({
    mutationFn: async (body: CreateOrderPayload) => {
      const res = await api.post<OrderWriteResponse>("/orders", body);
      return res.data;
    },
  });

  const buildPayload = useCallback((): CreateOrderPayload | null => {
    if (localLines.length === 0) return null;
    const fields = customFieldsQuery.data ?? [];
    const cf: Record<string, string | number | boolean> = {};
    for (const f of fields) {
      if (!customFieldApplies(f, serviceMode)) continue;
      const v = customFieldValues[f.id];
      if (v !== undefined) cf[f.id] = v;
    }
    const picks = useCartStore.getState().staffPromoPickIds;
    return {
      serviceMode,
      tableId: serviceMode === "dine_in" ? tableId : null,
      notes: null,
      customFieldValues: Object.keys(cf).length ? cf : undefined,
      ...(picks.length ? { staffSelectedPromoRuleIds: picks } : {}),
      items: localLines.map((l) => ({
        menuItemId: l.menuItemId,
        variantId: l.variantId,
        quantity: l.quantity,
        addons: l.addons,
        notes: l.notes,
        course: l.course,
      })),
    };
  }, [localLines, serviceMode, tableId, customFieldsQuery.data, customFieldValues]);

  const invalidateOrderCaches = () => {
    if (outletId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(outletId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.active(outletId) });
    }
    if (orderIdParam) void queryClient.invalidateQueries({ queryKey: queryKeys.orders.detail(orderIdParam) });
    if (outletId) void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
  };

  const patchDetailCache = (data: OrderDetailResponse) => {
    if (orderIdParam) queryClient.setQueryData(queryKeys.orders.detail(orderIdParam), data);
  };

  const holdMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<OrderDetailResponse>(`/orders/${orderIdParam}/hold`, {});
      return res.data;
    },
    onSuccess: (data) => {
      patchDetailCache(data);
      invalidateOrderCaches();
      emitToast("Order placed on hold.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const unholdMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<OrderDetailResponse>(`/orders/${orderIdParam}/unhold`);
      return res.data;
    },
    onSuccess: (data) => {
      patchDetailCache(data);
      invalidateOrderCaches();
      emitToast("Hold removed.", "info");
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const fireCourseMutation = useMutation({
    mutationFn: async (course: "starter" | "main" | "dessert") => {
      const res = await api.post<OrderDetailResponse>(`/orders/${orderIdParam}/fire`, { course });
      return res.data;
    },
    onMutate: () => {
      kotIdsBeforeFireRef.current = new Set((orderDetailQuery.data?.kitchenTickets ?? []).map((t) => t.id));
    },
    onSuccess: async (data, course) => {
      patchDetailCache(data);
      invalidateOrderCaches();
      const label = course === "starter" ? "Starters" : course === "main" ? "Mains" : "Desserts";
      emitToast(`${label} fired to kitchen.`, "info");
      if (orderIdParam) {
        await autoPrintNewKitchenTickets(queryClient, orderIdParam, kotIdsBeforeFireRef.current, enableKotPref);
      }
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const fireCourseBusy = fireCourseMutation.isPending ? fireCourseMutation.variables : null;

  const clearPromoTimer = () => {
    if (promoTimerRef.current != null) {
      window.clearTimeout(promoTimerRef.current);
      promoTimerRef.current = null;
    }
  };

  const finishAfterKot = () => {
    clearPromoTimer();
    setPromoBannerLines(null);
    promoPendingNavRef.current = false;
    clearSession();
    setDupState(null);
    invalidateOrderCaches();
    navigate("/app/orders");
  };

  const showPromoApplied = (rows: PromoAppliedSummary[] | undefined, navigateAfterKot: boolean) => {
    if (!rows?.length) {
      if (navigateAfterKot) finishAfterKot();
      return;
    }
    const lines = rows.map((p) => `Promo applied: ${p.name} — ${formatCurrency(p.amount)}`);
    clearPromoTimer();
    setPromoBannerLines(lines);
    if (navigateAfterKot) {
      promoPendingNavRef.current = true;
      promoTimerRef.current = window.setTimeout(() => {
        promoTimerRef.current = null;
        setPromoBannerLines(null);
        promoPendingNavRef.current = false;
        finishAfterKot();
      }, 4000);
    } else {
      promoPendingNavRef.current = false;
      promoTimerRef.current = window.setTimeout(() => {
        promoTimerRef.current = null;
        setPromoBannerLines(null);
      }, 4000);
    }
  };

  const onPromoBannerClick = () => {
    clearPromoTimer();
    setPromoBannerLines(null);
    if (promoPendingNavRef.current) {
      promoPendingNavRef.current = false;
      finishAfterKot();
    }
  };

  const staffPromoPatchMutation = useMutation({
    mutationFn: async (p: { orderId: string; ids: string[] }) => {
      const res = await api.patch<OrderWriteResponse>(`/orders/${p.orderId}/staff-promo-picks`, {
        staffSelectedPromoRuleIds: p.ids,
      });
      return res.data;
    },
    onSuccess: (data) => {
      patchDetailCache(data);
      invalidateOrderCaches();
      showPromoApplied(data.promoApplied, false);
    },
    onError: (e) => emitToast(getApiErrorMessage(e)),
  });

  const onStaffPromoToggle = async (ruleId: string, on: boolean) => {
    const prev = useCartStore.getState().staffPromoPickIds;
    const next = on ? [...new Set([...prev, ruleId])] : prev.filter((id) => id !== ruleId);
    useCartStore.setState({ staffPromoPickIds: next });
    if (isNew || !orderIdParam || !orderDetail) return;
    if (!STAFF_PROMO_PICK_EDITABLE_STATUSES.has(orderDetail.status)) return;
    try {
      await staffPromoPatchMutation.mutateAsync({ orderId: orderIdParam, ids: next });
    } catch {
      useCartStore.setState({ staffPromoPickIds: prev });
    }
  };

  const sendNewToKitchen = async () => {
    const body = buildPayload();
    if (!body) return;
    try {
      const created = await createOrderMutation.mutateAsync(body);
      if (created.warning === "possible_duplicate") {
        setDupState({ orderId: created.id, promoApplied: created.promoApplied });
        return;
      }
      await kotMutation.mutateAsync(created.id);
      await autoPrintNewKitchenTickets(queryClient, created.id, new Set(), enableKotPref);
      showPromoApplied(created.promoApplied, true);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const confirmDupAndKot = async () => {
    if (!dupState) return;
    try {
      const prev = await queryClient.fetchQuery({
        queryKey: queryKeys.orders.detail(dupState.orderId),
        queryFn: async () => (await api.get<OrderDetailResponse>(`/orders/${dupState.orderId}`)).data,
      });
      const before = new Set(prev.kitchenTickets.map((t) => t.id));
      await kotMutation.mutateAsync(dupState.orderId);
      await autoPrintNewKitchenTickets(queryClient, dupState.orderId, before, enableKotPref);
      showPromoApplied(dupState.promoApplied, true);
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const saveAndExit = async () => {
    const body = buildPayload();
    if (!body) return;
    try {
      await saveExitMutation.mutateAsync(body);
      clearSession();
      invalidateOrderCaches();
      navigate("/app/orders");
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const sendExistingItems = async () => {
    if (!orderIdParam || pendingItems.length === 0) return;
    try {
      const data = await addItemsMutation.mutateAsync({
        id: orderIdParam,
        staffSelectedPromoRuleIds: useCartStore.getState().staffPromoPickIds,
        items: pendingItems.map((l) => ({
          menuItemId: l.menuItemId,
          variantId: l.variantId,
          quantity: l.quantity,
          addons: l.addons,
          notes: l.notes,
          course: l.course,
        })),
      });
      clearPendingItems();
      void orderDetailQuery.refetch();
      invalidateOrderCaches();
      emitToast("Items added to order.", "info");
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const onPatchServerLine = async (itemId: string, patch: { quantity?: number; notes?: string | null }) => {
    if (!orderIdParam) return;
    setRowBusy(itemId);
    try {
      await patchServerLineMutation.mutateAsync({ orderId: orderIdParam, itemId, ...patch });
      void orderDetailQuery.refetch();
      invalidateOrderCaches();
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setRowBusy(null);
    }
  };

  const onDeleteServerLine = async (itemId: string) => {
    if (!orderIdParam) return;
    setRowBusy(itemId);
    try {
      await deleteServerLineMutation.mutateAsync({ orderId: orderIdParam, itemId });
      void orderDetailQuery.refetch();
      invalidateOrderCaches();
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    } finally {
      setRowBusy(null);
    }
  };

  const sendCreatedToKitchen = async () => {
    const detail = orderDetailQuery.data;
    if (!orderIdParam || !detail || detail.status !== "created") return;
    const kotBefore = new Set(detail.kitchenTickets.map((t) => t.id));
    try {
      if (pendingItems.length > 0) {
        await addItemsMutation.mutateAsync({
          id: orderIdParam,
          staffSelectedPromoRuleIds: useCartStore.getState().staffPromoPickIds,
          items: pendingItems.map((l) => ({
            menuItemId: l.menuItemId,
            variantId: l.variantId,
            quantity: l.quantity,
            addons: l.addons,
            notes: l.notes,
            course: l.course,
          })),
        });
        clearPendingItems();
      }
      await kotMutation.mutateAsync(orderIdParam);
      void orderDetailQuery.refetch();
      invalidateOrderCaches();
      await autoPrintNewKitchenTickets(queryClient, orderIdParam, kotBefore, enableKotPref);
      emitToast("Sent to kitchen.", "info");
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  const saveExitCreated = async () => {
    if (!orderIdParam) return;
    try {
      if (pendingItems.length > 0) {
        await addItemsMutation.mutateAsync({
          id: orderIdParam,
          staffSelectedPromoRuleIds: useCartStore.getState().staffPromoPickIds,
          items: pendingItems.map((l) => ({
            menuItemId: l.menuItemId,
            variantId: l.variantId,
            quantity: l.quantity,
            addons: l.addons,
            notes: l.notes,
            course: l.course,
          })),
        });
        clearPendingItems();
      }
      invalidateOrderCaches();
      navigate("/app/orders/active");
    } catch (e) {
      emitToast(getApiErrorMessage(e));
    }
  };

  if (!canTakeOrders) {
    return <p className="text-body text-muted">You don&apos;t have permission to take orders.</p>;
  }

  if (!outletId) {
    return <p className="text-body text-muted">Select an outlet to continue.</p>;
  }

  if (!hydrated) {
    return (
      <div className="flex items-center justify-center p-12">
        <Spinner />
      </div>
    );
  }

  if (shiftQuery.isLoading) {
    return (
      <div
        className="fixed z-10 flex items-center justify-center bg-surface"
        style={{
          top: "var(--app-topbar-height)",
          left: "var(--app-nav-width)",
          right: 0,
          bottom: 0,
        }}
      >
        <Spinner size="md" />
      </div>
    );
  }

  if (shiftQuery.isSuccess && !shiftOpen) {
    if (canOpenShift) {
      navigate("/app/orders", { replace: true });
      return null;
    }
    return (
      <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-body text-primary">No shift is open for this outlet.</p>
        <p className="mt-2 text-body text-muted">Ask a manager to open a register shift before taking orders.</p>
        <Button type="button" className="mt-6" variant="secondary" onClick={() => navigate("/app/orders")}>
          Back to floor plan
        </Button>
      </div>
    );
  }

  if (isNew && serviceMode === "dine_in" && !tableId) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-body text-primary">No table selected.</p>
        <p className="mt-2 text-body text-muted">Choose an available table on the floor plan to start a dine-in order.</p>
        <Button type="button" className="mt-6" variant="secondary" onClick={() => navigate("/app/orders")}>
          Back to floor plan
        </Button>
      </div>
    );
  }

  if (!isNew && orderIdParam && !orderIdParamValid) {
    return (
      <div className="rounded-xl border border-border bg-card p-8">
        <p className="text-body text-danger">Invalid order link.</p>
        <p className="mt-2 text-body text-muted">The address does not contain a valid order ID.</p>
        <Button type="button" className="mt-4" variant="secondary" onClick={() => navigate("/app/orders")}>
          Back to floor plan
        </Button>
      </div>
    );
  }

  if (!isNew && orderDetailQuery.isError) {
    return (
      <div className="rounded-xl border border-border bg-card p-8">
        <p className="text-body text-danger">Could not load this order.</p>
        <Button type="button" className="mt-4" variant="secondary" onClick={() => navigate("/app/orders")}>
          Back
        </Button>
      </div>
    );
  }

  const sending =
    createOrderMutation.isPending ||
    kotMutation.isPending ||
    saveExitMutation.isPending ||
    addItemsMutation.isPending ||
    staffPromoPatchMutation.isPending ||
    holdMutation.isPending ||
    unholdMutation.isPending ||
    fireCourseMutation.isPending ||
    Boolean(printingKitchenOrderId);

  const contextLabel =
    serviceMode === "dine_in"
      ? tableName ?? "Table"
      : serviceMode === "takeaway"
        ? "Take-away"
        : "Delivery";

  const cartBusy = sending;

  const renderCart = () => (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col border-border bg-card",
        narrow ? "" : "rounded-xl border",
      )}
    >
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-label font-semibold uppercase tracking-wide text-muted">Order</p>
            <p className="text-heading font-semibold text-primary">{contextLabel}</p>
            <p className="text-label text-muted">{staffName}</p>
            {!isNew && orderDetail ? (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="text-[11px] text-muted">Invoice #{orderDetail.invoiceNumber}</p>
                {orderDetail.isOnHold ? (
                  <Badge variant="warning">On hold</Badge>
                ) : null}
              </div>
            ) : null}
          </div>
          {!isNew && orderDetail ? (
            <DropdownMenu
              align="right"
              trigger={<MoreVertical className="h-5 w-5" strokeWidth={1.75} aria-hidden />}
              items={[
                {
                  label: "Merge with another order",
                  onClick: () => setMergeOpen(true),
                  disabled: ["billed", "completed", "cancelled"].includes(orderDetail.status),
                },
                {
                  label: "Split order",
                  onClick: () => setSplitOpen(true),
                  disabled:
                    ["billed", "completed", "cancelled"].includes(orderDetail.status) ||
                    !orderItems.some((i) => i.kdsStatus !== "cancelled"),
                  title:
                    ["billed", "completed", "cancelled"].includes(orderDetail.status)
                      ? "Cannot split a closed order."
                      : !orderItems.some((i) => i.kdsStatus !== "cancelled")
                        ? "No splittable lines (all items are cancelled on kitchen)."
                        : undefined,
                },
              ]}
            />
          ) : null}
        </div>
        {isNew && reservationContext && serviceMode === "dine_in" ? (
          <p className="mt-2 rounded-lg border border-accent/30 bg-accent/10 px-2 py-1 text-label text-primary">
            Seating reservation for {reservationContext.guestName} — party of {reservationContext.partySize}.
          </p>
        ) : null}
      </div>

      <div
        className={cn(
          "min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3",
          cartBusy && "pointer-events-none opacity-60",
        )}
      >
        {dupState ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-body text-primary">
            <p>A similar order was just created for this table. Continue anyway?</p>
            <div className="mt-2 flex gap-2">
              <Button type="button" size="sm" onClick={() => void confirmDupAndKot()}>
                Yes, send
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setDupState(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}

        {staffPickableQuery.data && staffPickableQuery.data.length > 0 && canEditStaffPromos ? (
          <div className="rounded-lg border border-border bg-surface/60 p-3">
            <p className="mb-2 text-label font-semibold text-muted">Promos</p>
            <p className="mb-3 text-[12px] leading-snug text-muted">
              Nothing is applied until you add it here. Each promo only runs when its schedule and items match this
              order.
            </p>
            <ul className="space-y-3">
              {staffPickableQuery.data.map((p) => {
                const onOrder = staffPromoPickIds.includes(p.id);
                const offLabel =
                  p.discountType === "percentage" ? `${p.discountValue}% off` : `${formatCurrency(p.discountValue)} off`;
                const mode = p.applyMode === "per_line" ? "per_line" : "order_once";
                return (
                  <li key={p.id} className="rounded-lg border border-border bg-card px-3 py-2.5">
                    <p className="text-body font-semibold text-primary">{p.name}</p>
                    <p className="mt-0.5 text-body text-muted">{offLabel}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted">{promoAppliesToLabel(p.appliesTo)}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted">{promoApplyModeExplain(mode)}</p>
                    <div className="mt-2">
                      {onOrder ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={staffPromoPatchMutation.isPending}
                          onClick={() => void onStaffPromoToggle(p.id, false)}
                        >
                          Remove from order
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={staffPromoPatchMutation.isPending}
                          onClick={() => void onStaffPromoToggle(p.id, true)}
                        >
                          Add to order
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {isNew && applicableCustomFields.length > 0 ? (
          <div className="rounded-lg border border-border bg-surface/60 p-3">
            <p className="mb-2 text-label font-semibold text-muted">Order details</p>
            <div className="space-y-3">
              {applicableCustomFields.map((f) => {
                const label = `${f.label}${f.isRequired ? " *" : ""}`;
                const v = customFieldValues[f.id];
                if (f.fieldType === "text") {
                  return (
                    <Input
                      key={f.id}
                      label={label}
                      value={typeof v === "string" ? v : ""}
                      onChange={(e) => setCustomFieldValue(f.id, e.target.value)}
                    />
                  );
                }
                if (f.fieldType === "number") {
                  return (
                    <Input
                      key={f.id}
                      label={label}
                      inputMode="decimal"
                      value={typeof v === "number" && Number.isFinite(v) ? String(v) : ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === "") {
                          removeCustomFieldValue(f.id);
                          return;
                        }
                        const n = parseFloat(raw);
                        if (Number.isFinite(n)) setCustomFieldValue(f.id, n);
                      }}
                    />
                  );
                }
                if (f.fieldType === "boolean") {
                  return (
                    <div key={f.id} className="flex items-center justify-between gap-3">
                      <span className="text-body text-primary">{label}</span>
                      <Toggle
                        checked={v === true}
                        onChange={(next) => setCustomFieldValue(f.id, next)}
                        aria-label={f.label}
                      />
                    </div>
                  );
                }
                const opts = Array.isArray(f.options) ? f.options : [];
                return (
                  <div key={f.id} className="space-y-1">
                    <label className="block text-label font-medium text-muted" htmlFor={`cf-${f.id}`}>
                      {label}
                    </label>
                    <select
                      id={`cf-${f.id}`}
                      className="h-10 w-full rounded-lg border border-border bg-card px-3 text-body text-primary"
                      value={typeof v === "string" ? v : ""}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next === "") removeCustomFieldValue(f.id);
                        else setCustomFieldValue(f.id, next);
                      }}
                    >
                      <option value="">{f.isRequired ? "Select…" : "—"}</option>
                      {opts.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {!isNew && orderDetailQuery.isLoading ? (
          <Spinner />
        ) : null}

        {!isNew && serverLocked.length > 0 ? (
          <div>
            <p className="mb-2 text-label font-semibold text-muted">Sent to kitchen</p>
            <ul className="space-y-2">
              {serverLocked.map((it) => (
                <li
                  key={it.id}
                  className="rounded-lg border border-border bg-surface/80 px-3 py-2 text-body text-muted opacity-90"
                >
                  <div className="flex justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-medium text-primary">{it.menuItemName}</span>
                      <span
                        className="mt-0.5 block text-body font-medium tabular-nums text-primary"
                        aria-label={`Quantity ${it.quantity}`}
                      >
                        Qty {it.quantity}
                      </span>
                    </div>
                    <span className="shrink-0 self-start tabular-nums font-medium text-primary">
                      {it.lineTotal.toFixed(2)}
                    </span>
                  </div>
                  {it.variantName ? <p className="text-label">{it.variantName}</p> : null}
                  {it.addons.length > 0 ? (
                    <p className="text-label">{it.addons.map((a) => a.name).join(", ")}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {!isNew && serverEditable.length > 0 ? (
          <div>
            <p className="mb-2 text-label font-semibold text-muted">Not sent yet</p>
            <ul className="space-y-3">
              {serverEditable.map((it) => (
                <li key={it.id} className="rounded-lg border border-border px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-primary">{it.menuItemName}</p>
                      {it.variantName ? <p className="text-label text-muted">{it.variantName}</p> : null}
                    </div>
                    <button
                      type="button"
                      className="text-muted hover:text-danger"
                      aria-label="Remove"
                      disabled={rowBusy === it.id}
                      onClick={() => void onDeleteServerLine(it.id)}
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={rowBusy === it.id || it.quantity <= 1}
                      onClick={() => void onPatchServerLine(it.id, { quantity: it.quantity - 1 })}
                    >
                      −
                    </Button>
                    <span className="w-6 text-center text-body">{it.quantity}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={rowBusy === it.id}
                      onClick={() => void onPatchServerLine(it.id, { quantity: it.quantity + 1 })}
                    >
                      +
                    </Button>
                    <span className="ml-auto text-body font-medium">{it.lineTotal.toFixed(2)}</span>
                  </div>
                  {rowBusy === it.id ? <Spinner className="mt-2 h-4 w-4" /> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {!isNew && pendingItems.length > 0 ? (
          <div>
            <p className="mb-2 text-label font-semibold text-accent">New items</p>
            {renderLocalLines(pendingItems)}
          </div>
        ) : null}

        {isNew ? (
          localLines.length === 0 ? (
            <p className="py-8 text-center text-body text-muted">Tap menu items to add them to this order.</p>
          ) : (
            renderLocalLines(localLines)
          )
        ) : null}
      </div>

      <div className="border-t border-border bg-card px-4 py-3">
        {promoBannerLines?.length ? (
          <button
            type="button"
            role="status"
            onClick={() => onPromoBannerClick()}
            className="mb-3 w-full rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-left text-body text-primary transition-colors hover:bg-success/15"
          >
            {promoBannerLines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="mt-1 text-label text-muted">Tap to dismiss</p>
          </button>
        ) : null}

        <div className="mb-3 flex items-center justify-between text-body">
          <span className="text-muted">Subtotal</span>
          <span className="font-semibold text-primary">{displaySubtotal.toFixed(2)}</span>
        </div>

        {!isNew && orderDetail && orderItems.some((i) => i.course) ? (
          <div className="mb-3 flex flex-wrap gap-2">
            {(
              [
                { course: "starter" as const, label: "Fire Starters" },
                { course: "main" as const, label: "Fire Mains" },
                { course: "dessert" as const, label: "Fire Desserts" },
              ] as const
            ).map(({ course, label }) => {
              const hasPending = orderItems.some((i) => i.course === course && i.kdsStatus === "pending");
              const hasCourse = orderItems.some((i) => i.course === course);
              const active = hasCourse && hasPending;
              return (
                <Button
                  key={course}
                  type="button"
                  size="sm"
                  variant={active ? "primary" : "secondary"}
                  disabled={!active || fireCourseMutation.isPending}
                  loading={fireCourseBusy === course}
                  onClick={() => fireCourseMutation.mutate(course)}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        ) : null}

        {isNew ? (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              className="w-full"
              disabled={
                localLines.length === 0 ||
                Boolean(dupState) ||
                sending ||
                customFieldsBlocked
              }
              loading={createOrderMutation.isPending || kotMutation.isPending}
              onClick={() => void sendNewToKitchen()}
            >
              Send to kitchen
            </Button>
            <Button
              type="button"
              className="w-full"
              variant="secondary"
              disabled={
                localLines.length === 0 ||
                Boolean(dupState) ||
                sending ||
                customFieldsBlocked
              }
              loading={saveExitMutation.isPending}
              onClick={() => void saveAndExit()}
            >
              Save &amp; exit
            </Button>
          </div>
        ) : !orderDetail ? null : orderDetail.status === "created" ? (
          <>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                className="w-full"
                size="sm"
                disabled={
                  sending ||
                  Boolean(dupState) ||
                  (orderItems.length === 0 && pendingItems.length === 0)
                }
                loading={addItemsMutation.isPending || kotMutation.isPending}
                onClick={() => void sendCreatedToKitchen()}
              >
                Send to kitchen
              </Button>
              <Button
                type="button"
                className="w-full"
                size="sm"
                variant="ghost"
                disabled={sending}
                loading={pendingItems.length > 0 && addItemsMutation.isPending}
                onClick={() => void saveExitCreated()}
              >
                Save &amp; exit
              </Button>
            </div>
            <Divider className="my-3" />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={holdMutation.isPending || unholdMutation.isPending}
                disabled={sending}
                onClick={() =>
                  orderDetail.isOnHold ? unholdMutation.mutate() : holdMutation.mutate()
                }
              >
                {orderDetail.isOnHold ? "Remove hold" : "Hold order"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-danger hover:bg-danger/10"
                disabled={sending}
                onClick={() => setCancelOpen(true)}
              >
                Cancel order
              </Button>
            </div>
          </>
        ) : orderDetail.status === "sent_to_kitchen" || orderDetail.status === "preparing" ? (
          <>
            <Button
              type="button"
              className="mb-3 w-full"
              size="sm"
              disabled={sending}
              onClick={() => navigate(`/app/orders/${orderDetail.id}/bill`)}
            >
              Bill order
            </Button>
            {latestKitchenTicketId ? (
              <Button
                type="button"
                className="mb-3 w-full"
                size="sm"
                variant="secondary"
                disabled={sending}
                loading={printingKitchenOrderId === latestKitchenTicketId}
                onClick={() => void printKitchenOrder(latestKitchenTicketId, { isAuto: false })}
              >
                Reprint KOT
              </Button>
            ) : null}
            <p className="mb-2 text-label text-muted">Add items from the menu on the left.</p>
            {pendingItems.length > 0 ? (
              <Button
                type="button"
                className="mb-3 w-full"
                size="sm"
                variant="secondary"
                loading={addItemsMutation.isPending}
                disabled={sending}
                onClick={() => void sendExistingItems()}
              >
                Save new items
              </Button>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={holdMutation.isPending || unholdMutation.isPending}
                disabled={sending}
                onClick={() =>
                  orderDetail.isOnHold ? unholdMutation.mutate() : holdMutation.mutate()
                }
              >
                {orderDetail.isOnHold ? "Remove hold" : "Hold order"}
              </Button>
            </div>
            <Divider className="my-3" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-danger hover:bg-danger/10"
              disabled={sending}
              onClick={() => setCancelOpen(true)}
            >
              Cancel order
            </Button>
          </>
        ) : orderDetail.status === "ready" || orderDetail.status === "served" ? (
          <>
            <Button
              type="button"
              className="mb-3 w-full"
              size="sm"
              disabled={sending}
              onClick={() => navigate(`/app/orders/${orderDetail.id}/bill`)}
            >
              Bill order
            </Button>
            {latestKitchenTicketId ? (
              <Button
                type="button"
                className="mb-3 w-full"
                size="sm"
                variant="secondary"
                disabled={sending}
                loading={printingKitchenOrderId === latestKitchenTicketId}
                onClick={() => void printKitchenOrder(latestKitchenTicketId, { isAuto: false })}
              >
                Reprint KOT
              </Button>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                loading={holdMutation.isPending || unholdMutation.isPending}
                disabled={sending}
                onClick={() =>
                  orderDetail.isOnHold ? unholdMutation.mutate() : holdMutation.mutate()
                }
              >
                {orderDetail.isOnHold ? "Remove hold" : "Hold order"}
              </Button>
            </div>
            <Divider className="my-3" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-danger hover:bg-danger/10"
              disabled={sending}
              onClick={() => setCancelOpen(true)}
            >
              Cancel order
            </Button>
          </>
        ) : orderDetail.status === "billed" || orderDetail.status === "completed" ? (
          <div className="flex flex-col gap-2">
            {orderDetail.gstInvoiceNumber ? (
              <Button
                type="button"
                className="w-full"
                size="sm"
                onClick={() => navigate(`/app/orders/${orderDetail.id}/bill`)}
              >
                View bill
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              size="sm"
              onClick={() => navigate("/app/orders/active")}
            >
              Back to orders
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={holdMutation.isPending || unholdMutation.isPending}
              disabled={sending}
              onClick={() =>
                orderDetail.isOnHold ? unholdMutation.mutate() : holdMutation.mutate()
              }
            >
              {orderDetail.isOnHold ? "Remove hold" : "Hold order"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-danger hover:bg-danger/10"
              disabled={sending}
              onClick={() => setCancelOpen(true)}
            >
              Cancel order
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  function renderLocalLines(lines: CartLine[]) {
    return (
      <ul className="space-y-3">
        {lines.map((line) => (
          <li key={line.localId} className="rounded-lg border border-border px-3 py-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-primary">{line.name}</p>
                {line.variantName ? <p className="text-label text-muted">{line.variantName}</p> : null}
                {line.addonSummary ? <p className="text-label text-muted">{line.addonSummary}</p> : null}
              </div>
              <button
                type="button"
                className="shrink-0 text-muted hover:text-danger"
                aria-label="Remove line"
                onClick={() => removeLine(line.localId)}
              >
                ×
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => incrementLine(line.localId, -1)}
              >
                −
              </Button>
              <span className="w-6 text-center text-body">{line.quantity}</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => incrementLine(line.localId, 1)}>
                +
              </Button>
              <span className="ml-auto text-body font-medium">
                {(line.unitPriceSnapshot * line.quantity).toFixed(2)}
              </span>
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                placeholder="Notes"
                value={notesDraft[line.localId] ?? line.notes ?? ""}
                onChange={(e) =>
                  setNotesDraft((d) => ({ ...d, [line.localId]: e.target.value }))
                }
                onBlur={() => {
                  const v = notesDraft[line.localId];
                  if (v !== undefined) {
                    setLineNotes(line.localId, v.trim() || null);
                    setNotesDraft((d) => {
                      const n = { ...d };
                      delete n[line.localId];
                      return n;
                    });
                  }
                }}
                className="flex-1"
              />
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <div
        className="fixed z-10 flex flex-col gap-0 bg-surface lg:flex-row"
        style={{
          top: "var(--app-topbar-height)",
          left: "var(--app-nav-width)",
          right: 0,
          bottom: 0,
        }}
      >
        <section
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:w-[60%]",
            narrow ? "max-h-[55vh]" : "",
          )}
        >
          <div className="shrink-0 border-b border-border bg-card px-4 py-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter(null)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-body transition-colors",
                  categoryFilter === null ? "bg-accent/15 font-medium text-accent" : "bg-surface text-muted",
                )}
              >
                All
              </button>
              {rootCategories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryFilter(c.id)}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-body transition-colors",
                    categoryFilter === c.id ? "bg-accent/15 font-medium text-accent" : "bg-surface text-muted",
                  )}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <Input
              className="mt-3"
              placeholder="Search menu…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search menu"
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {itemsQuery.isLoading ? (
              <Spinner />
            ) : (
              <div
                className="grid gap-3"
                style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}
              >
                {filteredMenu.map((row) => {
                  const dishImg = menuItemImageSrc(row.imageUrl);
                  return (
                  <button
                    key={row.id}
                    type="button"
                    disabled={!row.isAvailable}
                    onClick={() => void handleItemTap(row)}
                    className={cn(
                      "flex flex-col rounded-xl border border-border bg-card p-3 text-left transition-colors",
                      row.isAvailable ? "hover:border-accent/40" : "cursor-not-allowed opacity-50",
                    )}
                  >
                    {dishImg ? (
                      <img
                        src={dishImg}
                        alt=""
                        className="mb-2 h-24 w-full rounded-lg border border-border object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="mb-2 flex h-24 w-full items-center justify-center rounded-lg border border-dashed border-border bg-surface text-[10px] text-muted">
                        No photo
                      </div>
                    )}
                    <span className="flex items-start gap-2">
                      <span
                        className={cn(
                          "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                          row.isVeg ? "bg-emerald-500" : "bg-rose-600",
                        )}
                        title={row.isVeg ? "Vegetarian" : "Non-veg"}
                      />
                      <span className="line-clamp-2 text-body font-medium text-primary">{row.name}</span>
                    </span>
                    <span className="mt-2 text-body font-semibold text-primary">
                      {row.basePrice.toFixed(2)}
                    </span>
                    {!row.isAvailable ? (
                      <span className="mt-1 text-[10px] uppercase text-muted">Unavailable</span>
                    ) : !row.isAvailableNow ? (
                      <span className="mt-1 text-[10px] uppercase text-amber-700/90">Outside hours</span>
                    ) : null}
                  </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {!narrow ? <div className="hidden w-px bg-border lg:block" /> : null}

        {!narrow ? (
          <section className="flex min-h-0 w-full min-w-[280px] max-w-md flex-col overflow-hidden border-l border-border bg-surface p-4 lg:w-[40%]">
            {renderCart()}
          </section>
        ) : null}
      </div>

      {narrow ? (
        <>
          <button
            type="button"
            className="fixed bottom-4 right-4 z-[20] flex items-center gap-2 rounded-full bg-accent px-4 py-3 text-body font-medium text-white shadow-lg"
            onClick={() => setMobileCartOpen(true)}
          >
            <ShoppingCart className="h-5 w-5" strokeWidth={1.75} />
            Cart{localCount > 0 ? ` (${localCount})` : ""}
          </button>
          <BottomSheet isOpen={mobileCartOpen} onClose={() => setMobileCartOpen(false)} title="Your order">
            {renderCart()}
          </BottomSheet>
        </>
      ) : null}

      {!isNew && orderDetail && outletId ? (
        <>
          <CancelOrderModal
            open={cancelOpen}
            onClose={() => setCancelOpen(false)}
            orderId={orderDetail.id}
            status={orderDetail.status}
            onAfterCancel={() => navigate("/app/orders")}
          />
          <MergeOrdersModal
            open={mergeOpen}
            onClose={() => setMergeOpen(false)}
            outletId={outletId}
            currentOrderId={orderDetail.id}
            serviceMode={orderDetail.serviceMode}
            sourceContextLabel={
              orderDetail.serviceMode === "dine_in"
                ? (orderDetail.table?.name ?? "Table")
                : orderDetail.serviceMode === "takeaway"
                  ? "Takeaway"
                  : "Delivery"
            }
            sourceInvoiceNumber={orderDetail.invoiceNumber}
            onSuccessNavigate={(id) => navigate(`/app/orders/${id}`)}
          />
          <SplitOrderSlideOver
            open={splitOpen}
            onClose={() => setSplitOpen(false)}
            outletId={outletId}
            orderId={orderDetail.id}
            orderDetail={orderDetail}
            onViewNewOrder={(id) => navigate(`/app/orders/${id}`)}
          />
        </>
      ) : null}

      {customise ? (
        <ItemCustomisationSheet
          isOpen
          onClose={() => setCustomise(null)}
          detail={customise}
          onAddToCart={(line) => {
            addLine(line);
            setCustomise(null);
          }}
        />
      ) : null}
    </>
  );
}

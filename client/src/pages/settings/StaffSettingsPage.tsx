import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { usePermission } from "../../hooks/usePermission";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { OWNER_SCOPED_SETTINGS_PERMISSION } from "../../lib/ownerPermissions";
import { queryKeys } from "../../lib/queryKeys";
import { useAuthStore } from "../../stores/auth";
import { useOutletSocket } from "../../providers/SocketProvider";

type StaffRow = {
  id: string;
  fullName: string;
  role: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  hasPin: boolean;
  commission_type: string | null;
  commission_value: number | null;
  last_shift_opened_at: string | null;
  clocked_in_since: string | null;
  last_clock_in_at: string | null;
};

const staffSchema = z
  .object({
    full_name: z.string().min(2, "Name is required"),
    role: z.enum(["owner", "manager", "cashier", "waiter", "kitchen_staff"]),
    email: z
      .string()
      .optional()
      .refine((v) => !v?.trim() || z.string().email().safeParse(v).success, "Invalid email"),
    phone: z.string().optional(),
    pin: z.string().optional().refine((p) => !p || /^\d{4}$/.test(p), "PIN must be 4 digits"),
    commission_type: z.enum(["none", "percentage", "flat"]),
    commission_value: z.coerce.number().nonnegative().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.commission_type !== "none") {
      if (data.commission_value === undefined || Number.isNaN(data.commission_value)) {
        ctx.addIssue({ code: "custom", message: "Enter a commission value", path: ["commission_value"] });
      }
    }
  });

type StaffFormValues = z.infer<typeof staffSchema>;

const STAFF_ROLES = ["owner", "manager", "cashier", "waiter", "kitchen_staff"] as const;

function normalizeStaffRole(role: string): (typeof STAFF_ROLES)[number] {
  return STAFF_ROLES.find((r) => r === role) ?? "cashier";
}

function emptyToUndef(s: string | undefined) {
  const t = s?.trim();
  return t ? t : undefined;
}

function roleBadgeVariant(role: string): "success" | "warning" | "danger" | "neutral" {
  if (role === "manager") return "warning";
  if (role === "cashier") return "success";
  if (role === "owner") return "neutral";
  return "neutral";
}

export function StaffSettingsPage() {
  const queryClient = useQueryClient();
  const canChangeRoles = usePermission(OWNER_SCOPED_SETTINGS_PERMISSION);
  const currentStaffId = useAuthStore((s) => s.user?.staff_id);
  const setUserName = useAuthStore((s) => s.setUserName);

  const [panel, setPanel] = useState<"closed" | "create" | "edit">("closed");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [initialRole, setInitialRole] = useState<string | null>(null);
  const [changePin, setChangePin] = useState(false);
  const [deactivateId, setDeactivateId] = useState<string | null>(null);

  const staffQuery = useQuery({
    queryKey: queryKeys.settings.staff.list,
    queryFn: async () => {
      const res = await api.get<StaffRow[]>("/settings/staff");
      return res.data;
    },
    /** Shifts also update via socket; keep tab switches fresh. */
    staleTime: 15_000,
  });

  const socket = useOutletSocket();
  useEffect(() => {
    if (!socket) return;
    const bump = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
    };
    socket.on("SHIFT_OPENED", bump);
    socket.on("SHIFT_CLOSED", bump);
    socket.on("TIME_CLOCK_IN", bump);
    socket.on("TIME_CLOCK_OUT", bump);
    return () => {
      socket.off("SHIFT_OPENED", bump);
      socket.off("SHIFT_CLOSED", bump);
      socket.off("TIME_CLOCK_IN", bump);
      socket.off("TIME_CLOCK_OUT", bump);
    };
  }, [socket, queryClient]);

  const form = useForm<StaffFormValues>({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      full_name: "",
      role: "cashier",
      email: "",
      phone: "",
      pin: "",
      commission_type: "none",
      commission_value: undefined,
    },
  });

  const watchedRole = useWatch({ control: form.control, name: "role" });
  const watchedCommissionType = useWatch({ control: form.control, name: "commission_type" });

  const managerWarning =
    panel === "edit" &&
    initialRole &&
    (watchedRole === "manager" || initialRole === "manager") &&
    watchedRole !== initialRole;

  const openCreate = () => {
    setPanel("create");
    setEditingId(null);
    setInitialRole(null);
    setChangePin(true);
    form.reset({
      full_name: "",
      role: "cashier",
      email: "",
      phone: "",
      pin: "",
      commission_type: "none",
      commission_value: undefined,
    });
  };

  const openEdit = (row: StaffRow) => {
    setPanel("edit");
    setEditingId(row.id);
    setInitialRole(row.role);
    setChangePin(false);
    form.reset({
      full_name: row.fullName,
      role: normalizeStaffRole(row.role),
      email: row.email ?? "",
      phone: row.phone ?? "",
      pin: "",
      commission_type:
        row.commission_type === "percentage" || row.commission_type === "flat"
          ? row.commission_type
          : "none",
      commission_value: row.commission_value ?? undefined,
    });
  };

  const createMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      await api.post("/settings/staff", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
      setPanel("closed");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => {
      await api.patch(`/settings/staff/${id}`, body);
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
      if (currentStaffId && vars.id === currentStaffId) {
        const nextName = form.getValues("full_name").trim();
        if (nextName) setUserName(nextName);
      }
      setPanel("closed");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/settings/staff/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.staff.list });
      setDeactivateId(null);
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    const base: Record<string, unknown> = {
      full_name: values.full_name.trim(),
      email: emptyToUndef(values.email),
      phone: emptyToUndef(values.phone),
    };
    const editingOwner = panel === "edit" && initialRole === "owner";
    if ((panel === "create" || canChangeRoles) && !editingOwner) {
      base.role = values.role;
    }
    if (values.commission_type !== "none") {
      base.commission_type = values.commission_type;
      base.commission_value = values.commission_value;
    }
    if (panel === "create" && values.pin) {
      base.pin = values.pin;
    }
    if (panel === "edit" && editingId) {
      if (changePin && values.pin) {
        base.pin = values.pin;
      }
      updateMutation.mutate({ id: editingId, body: base });
    } else if (panel === "create") {
      createMutation.mutate(base);
    }
  });

  const busy = createMutation.isPending || updateMutation.isPending;
  const colTpl =
    "minmax(0,1.8fr) minmax(0,0.85fr) minmax(0,0.65fr) minmax(0,0.75fr) minmax(0,0.95fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(0,1fr)";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title font-semibold text-primary">Staff</h1>
        <Button type="button" size="sm" onClick={openCreate}>
          Add staff
        </Button>
      </div>

      {staffQuery.isLoading ? (
        <p className="text-body text-muted">Loading staff…</p>
      ) : staffQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(staffQuery.error)}</p>
      ) : (
        <Table columnTemplate={colTpl}>
          <TableRow header>
            <TableCell>Name</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>PIN</TableCell>
            <TableCell title="Status is based on current clock-in/out state">Status</TableCell>
            <TableCell title="When this person last opened a register shift on the POS (not the same as account status)">
              Last shift opened
            </TableCell>
            <TableCell title="Personal time clock: clock in/out from the top bar">
              Staff time clock
            </TableCell>
            <TableCell>Actions</TableCell>
          </TableRow>
          {(staffQuery.data ?? []).map((s) => (
            <TableRow key={s.id} onClick={() => openEdit(s)}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Avatar name={s.fullName} />
                  <span className="font-medium">{s.fullName}</span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={roleBadgeVariant(s.role)} className="capitalize">
                  {s.role.replace("_", " ")}
                </Badge>
              </TableCell>
              <TableCell>{s.hasPin ? "Yes" : "No"}</TableCell>
              <TableCell>
                <Badge
                  variant={s.isActive && Boolean(s.clocked_in_since) ? "success" : "neutral"}
                  title="Status reflects current time-clock state"
                >
                  {s.isActive && s.clocked_in_since ? "Active" : "Inactive"}
                </Badge>
              </TableCell>
              <TableCell className="text-muted">
                {s.last_shift_opened_at ? (
                  format(new Date(s.last_shift_opened_at), "MMM d, yyyy HH:mm")
                ) : (
                  <span title="No register shift has been opened while signed in as this team member yet">
                    Never
                  </span>
                )}
              </TableCell>
              <TableCell className="align-top">
                <div className="flex flex-col gap-1">
                  {s.clocked_in_since ? (
                    <div>
                      <Badge variant="success">On clock</Badge>
                      <span className="mt-0.5 block text-label text-muted">
                        since {format(new Date(s.clocked_in_since), "MMM d, HH:mm")}
                      </span>
                    </div>
                  ) : (
                    <span className="text-label text-muted">Off clock</span>
                  )}
                  <span className="text-label text-muted">
                    Last in:{" "}
                    {s.last_clock_in_at
                      ? format(new Date(s.last_clock_in_at), "MMM d, yyyy HH:mm")
                      : "Never"}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                  <Button type="button" size="sm" variant="secondary" onClick={() => openEdit(s)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!s.isActive}
                    onClick={() => setDeactivateId(s.id)}
                  >
                    Deactivate
                  </Button>
                </div>
                {deactivateId === s.id ? (
                  <div className="mt-2 rounded-lg border border-border bg-surface/50 p-2 text-body">
                    <p className="mb-2">Deactivate this team member?</p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        loading={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(s.id)}
                      >
                        Confirm
                      </Button>
                      <Button type="button" size="sm" variant="secondary" onClick={() => setDeactivateId(null)}>
                        Cancel
                      </Button>
                    </div>
                    {deleteMutation.isError ? (
                      <p className="mt-2 text-label text-danger">{getApiErrorMessage(deleteMutation.error)}</p>
                    ) : null}
                  </div>
                ) : null}
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}

      {panel !== "closed" ? (
        <Card className="p-6">
          <h2 className="mb-4 text-heading font-semibold text-primary">
            {panel === "create" ? "Add staff" : "Edit staff"}
          </h2>
          {managerWarning ? (
            <p className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-body text-primary">
              You are changing a manager assignment. This affects who can access sensitive actions across the
              outlet.
            </p>
          ) : null}
          <form className="grid gap-4 md:grid-cols-2" onSubmit={onSubmit}>
            <Input label="Full name" {...form.register("full_name")} error={form.formState.errors.full_name?.message} />
            {panel === "create" || (canChangeRoles && initialRole !== "owner") ? (
              <Select label="Role" {...form.register("role")} error={form.formState.errors.role?.message}>
                <option value="cashier">Cashier</option>
                <option value="waiter">Waiter</option>
                <option value="kitchen_staff">Kitchen staff</option>
                <option value="manager">Manager</option>
              </Select>
            ) : (
              <div>
                <p className="text-label uppercase tracking-wide text-muted">Role</p>
                <p className="mt-1 text-body capitalize text-primary">{watchedRole?.replace("_", " ")}</p>
              </div>
            )}
            <Input label="Email (optional)" {...form.register("email")} error={form.formState.errors.email?.message} />
            <Input label="Phone (optional)" {...form.register("phone")} error={form.formState.errors.phone?.message} />
            {panel === "edit" ? (
              <div className="md:col-span-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setChangePin((c) => !c)}>
                  {changePin ? "Cancel PIN change" : "Change PIN"}
                </Button>
                {changePin ? (
                  <Input
                    className="mt-2 max-w-xs"
                    label="New PIN"
                    type="password"
                    autoComplete="new-password"
                    placeholder="••••"
                    {...form.register("pin")}
                    error={form.formState.errors.pin?.message}
                  />
                ) : (
                  <p className="mt-2 text-body text-muted">PIN: ••••••••</p>
                )}
              </div>
            ) : (
              <Input
                className="md:col-span-2 max-w-xs"
                label="PIN (optional)"
                type="password"
                autoComplete="new-password"
                {...form.register("pin")}
                error={form.formState.errors.pin?.message}
              />
            )}
            <Select
              label="Commission type"
              {...form.register("commission_type")}
              error={form.formState.errors.commission_type?.message}
            >
              <option value="none">None</option>
              <option value="percentage">Percentage</option>
              <option value="flat">Flat</option>
            </Select>
            {watchedCommissionType !== "none" ? (
              <Input
                label="Commission value"
                type="number"
                step="any"
                {...form.register("commission_value")}
                error={form.formState.errors.commission_value?.message}
              />
            ) : null}
            <div className="md:col-span-2 flex flex-wrap gap-2">
              <Button type="submit" loading={busy}>
                Save
              </Button>
              <Button type="button" variant="secondary" onClick={() => setPanel("closed")}>
                Cancel
              </Button>
              {createMutation.isError ? (
                <span className="text-body text-danger">{getApiErrorMessage(createMutation.error)}</span>
              ) : null}
              {updateMutation.isError ? (
                <span className="text-body text-danger">{getApiErrorMessage(updateMutation.error)}</span>
              ) : null}
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}

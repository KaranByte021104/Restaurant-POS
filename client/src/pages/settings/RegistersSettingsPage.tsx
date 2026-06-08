import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { SlideOver } from "../../components/ui/SlideOver";
import { Table, TableCell, TableRow } from "../../components/ui/Table";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import { emitToast } from "../../lib/toastBus";
import { downloadShiftReportPdf, shiftReportPdfErrorMessage } from "../../lib/shiftReportPdf";

type RegisterRow = {
  id: string;
  name: string;
  is_active: boolean;
  shift_open: boolean;
  opened_by_staff_name: string | null;
};

type RegisterDetailDto = {
  register: {
    id: string;
    name: string;
    serial_number: string | null;
    device_identifier: string | null;
    is_active: boolean;
  };
  recent_shifts: Array<{
    id: string;
    status: string;
    opened_at: string;
    closed_at: string | null;
    staff_name: string;
    opening_float: number;
    closing_float: number | null;
    variance: number | null;
    sales_total: number | null;
  }>;
  current_month_summary: {
    orders_processed: number;
    total_sales: number;
  };
};

const nameSchema = z.object({
  register_name: z.string().min(1, "Name is required").max(120),
});

type NameForm = z.infer<typeof nameSchema>;

export function RegistersSettingsPage() {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pdfShiftId, setPdfShiftId] = useState<string | null>(null);

  const registersQuery = useQuery({
    queryKey: queryKeys.settings.registers.list,
    queryFn: async () => {
      const res = await api.get<RegisterRow[]>("/settings/registers");
      return res.data;
    },
  });

  const detailQuery = useQuery({
    queryKey: ["settings", "registers", "detail", detailId] as const,
    queryFn: async () => {
      const res = await api.get<RegisterDetailDto>(`/settings/registers/${detailId}`);
      return res.data;
    },
    enabled: Boolean(detailId),
  });

  const createForm = useForm<NameForm>({
    resolver: zodResolver(nameSchema),
    defaultValues: { register_name: "" },
  });

  const renameForm = useForm<NameForm>({
    resolver: zodResolver(nameSchema),
    defaultValues: { register_name: "" },
  });

  const createMutation = useMutation({
    mutationFn: async (register_name: string) => {
      await api.post("/settings/registers", { register_name });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
      setAdding(false);
      createForm.reset({ register_name: "" });
    },
  });

  const renameMutation = useMutation({
    mutationFn: async ({ id, register_name }: { id: string; register_name: string }) => {
      await api.patch(`/settings/registers/${id}`, { register_name });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
      queryClient.invalidateQueries({ queryKey: ["settings", "registers", "detail", detailId] });
      if (detailQuery.data?.register) {
        renameForm.reset({ register_name: detailQuery.data.register.name });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/settings/registers/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.registers.list });
      queryClient.invalidateQueries({ queryKey: queryKeys.settings.outlets.all });
      setDeleteId(null);
      setDetailId(null);
    },
  });

  const colTpl = "minmax(0,1.4fr) minmax(0,0.9fr) minmax(0,1.2fr) minmax(0,0.9fr)";

  const selectedRow = (registersQuery.data ?? []).find((r) => r.id === detailId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title font-semibold text-primary">Registers</h1>
        <Button type="button" size="sm" onClick={() => setAdding((v) => !v)}>
          {adding ? "Cancel" : "Add register"}
        </Button>
      </div>

      {adding ? (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
          onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v.register_name.trim()))}
        >
          <Input
            label="Register name"
            className="min-w-[12rem] flex-1"
            {...createForm.register("register_name")}
            error={createForm.formState.errors.register_name?.message}
          />
          <Button type="submit" loading={createMutation.isPending}>
            Create
          </Button>
          {createMutation.isError ? (
            <span className="text-body text-danger">{getApiErrorMessage(createMutation.error)}</span>
          ) : null}
        </form>
      ) : null}

      {registersQuery.isLoading ? (
        <p className="text-body text-muted">Loading registers…</p>
      ) : registersQuery.isError ? (
        <p className="text-body text-danger">{getApiErrorMessage(registersQuery.error)}</p>
      ) : (
        <Table columnTemplate={colTpl}>
          <TableRow header>
            <TableCell>Register name</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Shift</TableCell>
            <TableCell />
          </TableRow>
          {(registersQuery.data ?? []).map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">
                <button
                  type="button"
                  className="text-left font-medium text-accent hover:underline"
                  onClick={() => {
                    setDetailId(r.id);
                    renameForm.reset({ register_name: r.name });
                  }}
                >
                  {r.name}
                </button>
              </TableCell>
              <TableCell>
                <Badge variant={r.is_active ? "success" : "neutral"}>
                  {r.is_active ? "Active" : "Inactive"}
                </Badge>
              </TableCell>
              <TableCell>
                {r.shift_open ? (
                  <Badge variant="success">
                    Open{r.opened_by_staff_name ? ` · ${r.opened_by_staff_name}` : ""}
                  </Badge>
                ) : (
                  <Badge variant="neutral">Closed</Badge>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDetailId(r.id);
                      renameForm.reset({ register_name: r.name });
                    }}
                  >
                    View
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={r.shift_open}
                    onClick={() => {
                      setDetailId(r.id);
                      setDeleteId(r.id);
                      renameForm.reset({ register_name: r.name });
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </Table>
      )}

      <SlideOver
        isOpen={Boolean(detailId)}
        onClose={() => {
          setDetailId(null);
          setDeleteId(null);
        }}
        title={detailQuery.data?.register.name ?? selectedRow?.name ?? "Register"}
      >
        {detailQuery.isLoading ? (
          <p className="text-body text-muted">Loading…</p>
        ) : detailQuery.isError ? (
          <p className="text-body text-danger">{getApiErrorMessage(detailQuery.error)}</p>
        ) : detailQuery.data ? (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => renameForm.reset({ register_name: detailQuery.data.register.name })}
              >
                Edit name
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!detailQuery.data.register.is_active}
                onClick={() => setDeleteId(detailQuery.data.register.id)}
              >
                Delete
              </Button>
            </div>

            <form
              className="rounded-lg border border-border bg-surface/40 p-4"
              onSubmit={renameForm.handleSubmit((v) =>
                renameMutation.mutate({
                  id: detailQuery.data!.register.id,
                  register_name: v.register_name.trim(),
                }),
              )}
            >
              <p className="mb-2 text-label font-medium text-primary">Rename register</p>
              <div className="flex flex-wrap items-end gap-2">
                <Input
                  label="Name"
                  className="min-w-[12rem] flex-1"
                  {...renameForm.register("register_name")}
                  error={renameForm.formState.errors.register_name?.message}
                />
                <Button type="submit" size="sm" loading={renameMutation.isPending}>
                  Save
                </Button>
              </div>
              {renameMutation.isError ? (
                <p className="mt-2 text-label text-danger">{getApiErrorMessage(renameMutation.error)}</p>
              ) : null}
            </form>

            <div>
              <p className="text-label font-medium text-muted">Shift status</p>
              <p className="text-body text-primary">
                {selectedRow?.shift_open ? "Shift open" : "No open shift"}
              </p>
            </div>

            {detailQuery.data.register.device_identifier ? (
              <div>
                <p className="text-label font-medium text-muted">Device</p>
                <p className="font-mono text-body text-primary">{detailQuery.data.register.device_identifier}</p>
              </div>
            ) : (
              <p className="text-body text-muted">No device identifier assigned.</p>
            )}

            <div>
              <p className="mb-2 text-label font-medium text-primary">This month</p>
              <p className="text-body text-muted">
                {detailQuery.data.current_month_summary.orders_processed} orders · ₹
                {detailQuery.data.current_month_summary.total_sales.toFixed(2)} sales
              </p>
            </div>

            <div>
              <p className="mb-2 text-heading font-semibold text-primary">Last 10 shifts</p>
              <ul className="space-y-2">
                {detailQuery.data.recent_shifts.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-lg border border-border bg-card px-3 py-2 text-label text-primary"
                  >
                    <div className="flex flex-wrap justify-between gap-2">
                      <span>{format(new Date(s.opened_at), "dd MMM yyyy, HH:mm")}</span>
                      <span className="text-muted">{s.staff_name}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-muted">
                      <span>Open: ₹{s.opening_float.toFixed(2)}</span>
                      <span>Close: {s.closing_float != null ? `₹${s.closing_float.toFixed(2)}` : "—"}</span>
                      <span>Variance: {s.variance != null ? `₹${s.variance.toFixed(2)}` : "—"}</span>
                      <span>Sales: {s.sales_total != null ? `₹${s.sales_total.toFixed(2)}` : "—"}</span>
                      {s.closed_at ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="ml-auto"
                          loading={pdfShiftId === s.id}
                          onClick={() => {
                            setPdfShiftId(s.id);
                            void downloadShiftReportPdf(s.id)
                              .catch((e) => emitToast(shiftReportPdfErrorMessage(e)))
                              .finally(() => setPdfShiftId(null));
                          }}
                        >
                          PDF report
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {deleteId === detailQuery.data.register.id ? (
              <div className="rounded-lg border border-border bg-surface/50 p-4">
                <p className="mb-2 text-body">Delete this register?</p>
                {selectedRow?.shift_open ? (
                  <p className="mb-2 text-danger">Close the open shift on this register before deleting.</p>
                ) : null}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={selectedRow?.shift_open}
                    loading={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(detailQuery.data!.register.id)}
                  >
                    Delete
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setDeleteId(null)}>
                    Cancel
                  </Button>
                </div>
                {deleteMutation.isError ? (
                  <p className="mt-2 text-label text-danger">{getApiErrorMessage(deleteMutation.error)}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOver>
    </div>
  );
}

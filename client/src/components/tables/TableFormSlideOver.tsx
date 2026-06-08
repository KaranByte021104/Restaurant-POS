import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "../ui/Button";
import { Divider } from "../ui/Divider";
import { Input } from "../ui/Input";
import { SlideOver } from "../ui/SlideOver";
import { api } from "../../lib/api";
import { getApiErrorMessage } from "../../lib/apiErrors";
import { queryKeys } from "../../lib/queryKeys";
import type { TableRow } from "../../types/tables";

const formSchema = z.object({
  tableName: z.string().min(1, "Name is required"),
  section: z.string().optional(),
  capacity: z.coerce.number().int().positive(),
  shape: z.enum(["rectangle", "circle"]),
  posX: z.coerce.number(),
  posY: z.coerce.number(),
});

type FormValues = z.infer<typeof formSchema>;

type Props = {
  isOpen: boolean;
  onClose: () => void;
  outletId: string;
  /** null = create */
  editing: TableRow | null;
  sectionSuggestions: string[];
};

export function TableFormSlideOver({ isOpen, onClose, outletId, editing, sectionSuggestions }: Props) {
  const queryClient = useQueryClient();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      tableName: "",
      section: "",
      capacity: 4,
      shape: "rectangle",
      posX: 0,
      posY: 0,
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      form.reset({
        tableName: editing.tableName,
        section: editing.section ?? "",
        capacity: editing.capacity,
        shape: editing.shape,
        posX: editing.posX,
        posY: editing.posY,
      });
    } else {
      form.reset({
        tableName: "",
        section: "",
        capacity: 4,
        shape: "rectangle",
        posX: 0,
        posY: 0,
      });
    }
  }, [isOpen, editing, form]);

  const createMut = useMutation({
    mutationFn: async (v: FormValues) => {
      await api.post("/tables", {
        tableName: v.tableName.trim(),
        section: v.section?.trim() || null,
        capacity: v.capacity,
        shape: v.shape,
        posX: v.posX,
        posY: v.posY,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      onClose();
    },
    onError: (e) => form.setError("root", { message: getApiErrorMessage(e) }),
  });

  const patchMut = useMutation({
    mutationFn: async (v: FormValues) => {
      if (!editing) return;
      await api.patch(`/tables/${editing.id}`, {
        tableName: v.tableName.trim(),
        section: v.section?.trim() || null,
        capacity: v.capacity,
        shape: v.shape,
        posX: v.posX,
        posY: v.posY,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tables(outletId) });
      onClose();
    },
    onError: (e) => form.setError("root", { message: getApiErrorMessage(e) }),
  });

  const onSubmit = form.handleSubmit((v) => {
    form.clearErrors("root");
    if (editing) patchMut.mutate(v);
    else createMut.mutate(v);
  });

  const pending = createMut.isPending || patchMut.isPending;
  const datalistId = "table-section-suggestions";

  return (
    <SlideOver isOpen={isOpen} onClose={onClose} title={editing ? "Edit table" : "Add table"}>
      <form className="max-w-lg space-y-4" onSubmit={onSubmit}>
        {form.formState.errors.root ? (
          <p className="text-body text-danger">{form.formState.errors.root.message}</p>
        ) : null}
        <Input label="Table name" {...form.register("tableName")} error={form.formState.errors.tableName?.message} />
        <div>
          <label className="text-label uppercase tracking-wide text-muted" htmlFor="section">
            Section
          </label>
          <input
            id="section"
            list={datalistId}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-card px-3 text-body text-primary outline-none focus-visible:ring-2 focus-visible:ring-accent"
            {...form.register("section")}
          />
          <datalist id={datalistId}>
            {sectionSuggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <Input
          label="Capacity"
          type="number"
          min={1}
          {...form.register("capacity")}
          error={form.formState.errors.capacity?.message}
        />
        <div>
          <span className="text-label uppercase tracking-wide text-muted">Shape</span>
          <div className="mt-2 inline-flex rounded-lg border border-border p-0.5">
            {(["rectangle", "circle"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => form.setValue("shape", s)}
                className={`rounded-md px-3 py-1.5 text-body capitalize ${
                  form.watch("shape") === s ? "bg-accent text-white" : "text-muted"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Position X" type="number" step="0.01" {...form.register("posX")} error={form.formState.errors.posX?.message} />
          <Input label="Position Y" type="number" step="0.01" {...form.register("posY")} error={form.formState.errors.posY?.message} />
        </div>
        <Divider />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={pending}>
            Save
          </Button>
        </div>
      </form>
    </SlideOver>
  );
}

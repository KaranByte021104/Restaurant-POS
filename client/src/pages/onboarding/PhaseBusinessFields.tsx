import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { FileField } from "../../components/ui/FileField";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";

const schema = z.object({
  business_type: z.string().min(2),
  pan: z.string().min(8).max(20).optional().or(z.literal("")),
  gstin: z.string().min(8).max(20).optional().or(z.literal("")),
  logo_url: z.string().url().optional().or(z.literal("")),
});

type Form = z.infer<typeof schema>;

const businessTypes = [
  { value: "Sole Proprietorship", label: "Sole Proprietorship" },
  { value: "Partnership", label: "Partnership" },
  { value: "Private Ltd", label: "Private Ltd" },
  { value: "LLP", label: "LLP" },
];

export function PhaseBusinessFields({
  loading,
  errorMessage,
  onBack,
  onSubmit,
}: {
  loading: boolean;
  errorMessage?: string;
  onBack: () => void;
  onSubmit: (v: Record<string, string>) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<Form>({ resolver: zodResolver(schema), mode: "onBlur" });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((data) => {
        const payload: Record<string, string> = { business_type: data.business_type };
        if (data.pan) payload.pan = data.pan;
        if (data.gstin) payload.gstin = data.gstin;
        if (data.logo_url) payload.logo_url = data.logo_url;
        onSubmit(payload);
      })}
    >
      <h1 className="text-title font-semibold text-primary">Business details</h1>
      <Select label="Business type" {...register("business_type")} error={errors.business_type?.message}>
        <option value="">Select…</option>
        {businessTypes.map((b) => (
          <option key={b.value} value={b.value}>
            {b.label}
          </option>
        ))}
      </Select>
      <Input label="PAN number (optional)" {...register("pan")} error={errors.pan?.message} />
      <Input label="Merchant GST (optional)" {...register("gstin")} error={errors.gstin?.message} />
      <FileField
        label="Logo"
        hint="Preview only this sprint — upload wiring comes later."
        error={errors.logo_url?.message}
        onFile={(file) => {
          if (!file) {
            setPreview(null);
            setValue("logo_url", "");
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            const url = String(reader.result ?? "");
            setPreview(url);
            setValue("logo_url", url, { shouldValidate: true });
          };
          reader.readAsDataURL(file);
        }}
      />
      {preview ? (
        <img src={preview} alt="Logo preview" className="h-16 w-16 rounded-lg border border-border object-cover" />
      ) : null}
      {errorMessage ? <p className="text-body text-danger">{errorMessage}</p> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onBack} disabled={loading}>
          Back
        </Button>
        <Button type="submit" className="flex-1" loading={loading}>
          Finish
        </Button>
      </div>
    </form>
  );
}

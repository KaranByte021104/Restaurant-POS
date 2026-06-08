import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";

const schema = z.object({
  outlet_name: z.string().min(2),
  address_line1: z.string().min(2),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().min(3),
  gstin: z.string().min(8).max(20).optional().or(z.literal("")),
  outlet_phone: z.string().min(8).max(20),
  timezone: z.string().min(2),
});

type Form = z.infer<typeof schema>;

const timezones = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York"];

export function PhaseOutletFields({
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
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    mode: "onBlur",
    defaultValues: { timezone: "Asia/Kolkata" },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((data) => {
        const payload = { ...data };
        if (!payload.gstin) delete payload.gstin;
        onSubmit(payload);
      })}
    >
      <h1 className="text-title font-semibold text-primary">Your outlet</h1>
      <Input label="Outlet name" {...register("outlet_name")} error={errors.outlet_name?.message} />
      <Input label="Address line 1" {...register("address_line1")} error={errors.address_line1?.message} />
      <div className="grid grid-cols-2 gap-3">
        <Input label="City" {...register("city")} error={errors.city?.message} />
        <Input label="State" {...register("state")} error={errors.state?.message} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Pincode" {...register("pincode")} error={errors.pincode?.message} />
        <Input label="Outlet phone" {...register("outlet_phone")} error={errors.outlet_phone?.message} />
      </div>
      <Input label="GST number (optional)" {...register("gstin")} error={errors.gstin?.message} />
      <Select label="Timezone" {...register("timezone")} error={errors.timezone?.message}>
        {timezones.map((tz) => (
          <option key={tz} value={tz}>
            {tz}
          </option>
        ))}
      </Select>
      {errorMessage ? <p className="text-body text-danger">{errorMessage}</p> : null}
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="flex-1" onClick={onBack} disabled={loading}>
          Back
        </Button>
        <Button type="submit" className="flex-1" loading={loading}>
          Continue
        </Button>
      </div>
    </form>
  );
}

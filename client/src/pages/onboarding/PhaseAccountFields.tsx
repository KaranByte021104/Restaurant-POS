import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";

const schema = z
  .object({
    business_name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(8).max(20),
    password: z.string().min(8),
    confirm: z.string().min(8),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords must match" });

type Form = z.infer<typeof schema>;

export function PhaseAccountFields({
  loading,
  errorMessage,
  onSubmit,
}: {
  loading: boolean;
  errorMessage?: string;
  onSubmit: (v: Omit<Form, "confirm">) => void;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Form>({ resolver: zodResolver(schema), mode: "onBlur" });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={handleSubmit(({ confirm: _c, ...rest }) => onSubmit(rest))}
    >
      <h1 className="text-title font-semibold text-primary">Create your account</h1>
      <Input label="Business name" {...register("business_name")} error={errors.business_name?.message} />
      <Input label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
      <Input label="Phone" type="tel" {...register("phone")} error={errors.phone?.message} />
      <Input
        label="Password"
        type="password"
        autoComplete="new-password"
        {...register("password")}
        error={errors.password?.message}
      />
      <Input
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        {...register("confirm")}
        error={errors.confirm?.message}
      />
      {errorMessage ? <p className="text-body text-danger">{errorMessage}</p> : null}
      <Button type="submit" loading={loading} className="w-full">
        Continue
      </Button>
    </form>
  );
}

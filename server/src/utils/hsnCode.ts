import { ValidationError } from "./errors.js";

/** HSN/SAC: 4–8 decimal digits (Sprint 18). */
export const HSN_CODE_REGEX = /^\d{4,8}$/;

export function assertValidHsnCodeOrThrow(value: string | null | undefined, label = "hsnCode"): void {
  if (value == null || value === "") return;
  const v = value.trim();
  if (!HSN_CODE_REGEX.test(v)) {
    throw new ValidationError(`${label} must be 4–8 digits.`);
  }
}

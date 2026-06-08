import { isAxiosError } from "axios";

type ApiErrorBody = {
  message?: unknown;
  details?: { fieldErrors?: Record<string, string[] | string | undefined> };
};

export function getApiErrorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (isAxiosError(error)) {
    const data = error.response?.data as ApiErrorBody | undefined;
    const msg = data?.message;
    if (typeof msg === "string" && msg.trim()) {
      const fe = data?.details?.fieldErrors;
      if (fe && typeof fe === "object") {
        const first = Object.values(fe)
          .flat()
          .find((x): x is string => typeof x === "string" && x.trim().length > 0);
        if (first) return `${msg}: ${first}`;
      }
      return msg;
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

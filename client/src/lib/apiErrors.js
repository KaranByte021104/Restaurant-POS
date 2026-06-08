import { isAxiosError } from "axios";
export function getApiErrorMessage(error, fallback = "Something went wrong") {
    if (isAxiosError(error)) {
        const data = error.response?.data;
        const msg = data?.message;
        if (typeof msg === "string" && msg.trim()) {
            const fe = data?.details?.fieldErrors;
            if (fe && typeof fe === "object") {
                const first = Object.values(fe)
                    .flat()
                    .find((x) => typeof x === "string" && x.trim().length > 0);
                if (first)
                    return `${msg}: ${first}`;
            }
            return msg;
        }
    }
    if (error instanceof Error && error.message)
        return error.message;
    return fallback;
}

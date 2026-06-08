import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import axios from "axios";
import { emitToast } from "./toastBus";
function isNetworkFailure(error) {
    return axios.isAxiosError(error) && !error.response;
}
const queryCache = new QueryCache({
    onError: (error) => {
        if (isNetworkFailure(error)) {
            emitToast("Network error. Check your connection and try again.");
        }
    },
});
const mutationCache = new MutationCache({
    onError: (error) => {
        if (isNetworkFailure(error)) {
            emitToast("Network error. Check your connection and try again.");
        }
    },
});
export const queryClient = new QueryClient({
    queryCache,
    mutationCache,
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
            throwOnError: false,
        },
        mutations: {
            retry: 0,
            throwOnError: false,
        },
    },
});

import axios from "axios";
import { useAuthStore } from "../stores/auth";
import { getApiV1Base } from "./apiRoot";
import { browserAppPath, redirectAssignPath } from "./electronRouting";

const ACTIVE_OUTLET_HEADER = "X-Active-Outlet-Id";

function effectiveOutletIdForRequest(): string | null {
  const { user, outletIdOverride } = useAuthStore.getState();
  if (!user) return null;
  if (user.role === "owner" && outletIdOverride) return outletIdOverride;
  return user.outlet_id;
}

export const api = axios.create({
  baseURL: getApiV1Base(),
  withCredentials: true,
  timeout: 30_000,
});

api.interceptors.request.use((request) => {
  request.baseURL = getApiV1Base();
  return request;
});

api.interceptors.request.use((request) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    request.headers.Authorization = `Bearer ${token}`;
  }
  const oid = effectiveOutletIdForRequest();
  if (oid) {
    (request.headers as Record<string, string>)[ACTIVE_OUTLET_HEADER] = oid;
  }
  return request;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = (error.config ?? {}) as typeof error.config & { _retry?: boolean };
    if (error.response?.status !== 401 || originalRequest?._retry) {
      return Promise.reject(error);
    }

    originalRequest._retry = true;
    const { refreshToken, clearAuth, setAuth, user } = useAuthStore.getState();

    if (!refreshToken || !user) {
      clearAuth();
      if (typeof window !== "undefined" && !browserAppPath().startsWith("/login")) {
        redirectAssignPath("/login");
      }
      return Promise.reject(error);
    }

    try {
      const refreshResponse = await axios.post(
        `${getApiV1Base()}/auth/refresh`,
        null,
        { headers: { Authorization: `Bearer ${refreshToken}` } },
      );
      const { accessToken, refreshToken: nextRefreshToken, user: nextUser } = refreshResponse.data;
      setAuth({
        accessToken,
        refreshToken: nextRefreshToken,
        userJwt: nextUser as Record<string, unknown>,
      });
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return api(originalRequest);
    } catch {
      clearAuth();
      if (typeof window !== "undefined") {
        redirectAssignPath("/login");
      }
      return Promise.reject(error);
    }
  },
);

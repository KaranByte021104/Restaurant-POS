import axios from "axios";
import {
  clearKdsSession,
  getKdsAccessToken,
  getKdsRefreshToken,
  setKdsSession,
} from "./kdsStorage";

const API_ROOT = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

export const kdsApi = axios.create({
  baseURL: `${API_ROOT.replace(/\/$/, "")}/api/v1`,
  withCredentials: true,
  timeout: 30_000,
});

kdsApi.interceptors.request.use((request) => {
  const token = getKdsAccessToken();
  if (token) request.headers.Authorization = `Bearer ${token}`;
  return request;
});

kdsApi.interceptors.response.use(
  (r) => r,
  async (error) => {
    const originalRequest = (error.config ?? {}) as typeof error.config & { _retry?: boolean };
    if (error.response?.status !== 401 || originalRequest?._retry) {
      return Promise.reject(error);
    }
    const refresh = getKdsRefreshToken();
    if (!refresh) {
      clearKdsSession();
      return Promise.reject(error);
    }
    originalRequest._retry = true;
    try {
      const refreshResponse = await axios.post(
        `${API_ROOT.replace(/\/$/, "")}/api/v1/auth/refresh`,
        null,
        { headers: { Authorization: `Bearer ${refresh}` } },
      );
      const { accessToken, refreshToken: nextRefresh } = refreshResponse.data as {
        accessToken: string;
        refreshToken: string;
      };
      setKdsSession({ accessToken, refreshToken: nextRefresh });
      originalRequest.headers.Authorization = `Bearer ${accessToken}`;
      return kdsApi(originalRequest);
    } catch {
      clearKdsSession();
      return Promise.reject(error);
    }
  },
);

import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL;

export const apiOrigin = baseURL.replace(/\/api\/.*$/, "");

export const api = axios.create({
  baseURL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A separate instance (no interceptors) avoids re-triggering the 401 handler below
// when the refresh call itself fails.
const refreshClient = axios.create({ baseURL });

let refreshInFlight = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    const refreshToken = localStorage.getItem("refreshToken");

    if (response?.status !== 401 || config._retried || config.url === "/auth/refresh" || !refreshToken) {
      throw error;
    }
    config._retried = true;

    refreshInFlight ??= refreshClient
      .post("/auth/refresh", { refreshToken })
      .then(({ data }) => {
        localStorage.setItem("accessToken", data.accessToken);
        localStorage.setItem("refreshToken", data.refreshToken);
        return data.accessToken;
      })
      .catch((refreshError) => {
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        throw refreshError;
      })
      .finally(() => {
        refreshInFlight = null;
      });

    const accessToken = await refreshInFlight;
    config.headers.Authorization = `Bearer ${accessToken}`;
    return api.request(config);
  },
);

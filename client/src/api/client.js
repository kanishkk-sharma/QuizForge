import axios from 'axios';

const BASE = import.meta.env.VITE_API_URL || '/api';

// The access token lives in memory only. The refresh token is an httpOnly cookie the browser manages.
let accessToken = null;
let onAuthFail = () => {};
export const setAccessToken = (t) => { accessToken = t; };
export const setAuthFailHandler = (fn) => { onAuthFail = fn; };

const api = axios.create({ baseURL: BASE, withCredentials: true });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// Concurrent 401s share a single refresh request.
let refreshing = null;
export const refreshAccess = () => {
  if (!refreshing) {
    refreshing = axios
      .post(`${BASE}/auth/refresh`, null, { withCredentials: true })
      .then((res) => {
        accessToken = res.data.accessToken;
        return res.data;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
};

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const isAuthCall = original?.url?.startsWith('/auth/');
    if (error.response?.status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      try {
        await refreshAccess();
        original.headers.Authorization = `Bearer ${accessToken}`;
        return api(original);
      } catch {
        accessToken = null;
        onAuthFail();
      }
    }
    return Promise.reject(error);
  }
);

export const errMsg = (e) =>
  e?.response?.data?.errors?.[0]?.message ||
  e?.response?.data?.message ||
  (e?.request && !e?.response ? 'Cannot reach the server. Check your connection and try again.' : e?.message) ||
  'Something went wrong. Try again.';

export default api;

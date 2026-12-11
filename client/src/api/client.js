import axios from 'axios';

/**
 * Where the API lives.
 * - Not set (local dev, or frontend and API on the same domain): "/api", same origin.
 *   In dev, Vite forwards /api to the backend (see vite.config.js).
 * - Set (frontend and API on different domains): VITE_API_URL=https://api.example.com
 *   ("/api" is added if missing). It is read at build time, so rebuild after changing it.
 */
function apiBaseUrl() {
  const url = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (!url) return '/api';
  return url.endsWith('/api') ? url : `${url}/api`;
}

export const API_BASE_URL = apiBaseUrl();
export const api = axios.create({ baseURL: API_BASE_URL, withCredentials: true });

// Session expired or signed out in another tab: go to the login page instead of showing errors.
api.interceptors.response.use(undefined, (err) => {
  const url = err?.config?.url || '';
  if (err?.response?.status === 401 && !url.startsWith('/auth/') && window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
  return Promise.reject(err);
});

export const errorMessage = (err) =>
  err?.response?.data?.message || err?.message || 'Something went wrong';

/** Download a file from an API endpoint (keeps auth cookie). */
export async function downloadFile(url, fallbackName) {
  const res = await api.get(url, { responseType: 'blob' });
  const disposition = res.headers['content-disposition'] || '';
  const name = disposition.match(/filename="?([^"]+)"?/)?.[1] || fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = Object.assign(document.createElement('a'), { href, download: name });
  a.click();
  URL.revokeObjectURL(href);
}

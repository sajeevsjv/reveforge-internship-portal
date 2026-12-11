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
// 60s timeout: long enough for big exports, short enough that a dead connection doesn't spin forever.
export const api = axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: 60_000 });

// Session expired or signed out in another tab: go to the login page instead of showing errors.
api.interceptors.response.use(undefined, (err) => {
  const url = err?.config?.url || '';
  if (err?.response?.status === 401 && !url.startsWith('/auth/') && window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
  return Promise.reject(err);
});

const GATEWAY = [502, 503, 504];

/**
 * True when we can't tell whether the server finished the request: no reply, timeout, or a
 * proxy/gateway error (server restarting, crashed or unreachable). A save may still have gone through.
 */
export const isUncertainError = (err) =>
  Boolean(err) && !err.response?.data?.message && (!err.response || GATEWAY.includes(err.response.status) || err.code === 'ECONNABORTED');

/** A clear, human message for any API error. */
export function errorMessage(err) {
  if (!err) return 'Something went wrong';
  const serverMessage = err.response?.data?.message;
  if (serverMessage) return serverMessage;
  if (err.code === 'ERR_CANCELED') return 'The request was cancelled.';
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    return 'The server took too long to respond. Check the list before trying again: your change may have been saved.';
  }
  const status = err.response?.status;
  if (!err.response) {
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'You are offline. Check your internet connection and try again.'
      : "Couldn't reach the server. Check your connection, or try again in a moment.";
  }
  if (GATEWAY.includes(status)) {
    return "The server didn't respond properly (it may be restarting). The page has been refreshed: check whether your change was saved before trying again.";
  }
  const byStatus = {
    400: 'Some details are not valid. Please check and try again.',
    401: 'Your session has ended. Please sign in again.',
    403: "You don't have permission to do this.",
    404: 'This item no longer exists. It may have been deleted.',
    409: 'This conflicts with existing data. Refresh and try again.',
    413: 'The file or request is too large.',
    429: 'Too many attempts. Please wait a minute and try again.',
  };
  if (byStatus[status]) return byStatus[status];
  if (status >= 500) return 'Something went wrong on the server. Please try again.';
  return err.message || 'Something went wrong';
}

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

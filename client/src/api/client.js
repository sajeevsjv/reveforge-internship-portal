import axios from 'axios';

export const api = axios.create({ baseURL: '/api', withCredentials: true });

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

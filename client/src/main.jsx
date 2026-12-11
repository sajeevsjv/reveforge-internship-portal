import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api, isUncertainError } from './api/client';
import { AuthProvider } from './context/AuthContext';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { DownloadProvider } from './components/DownloadDialog';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry only when the server could not be reached; a 4xx answer won't change on retry.
      retry: (count, err) => count < 2 && (isUncertainError(err) || err?.response?.status >= 500),
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
      refetchOnWindowFocus: false,
    },
  },
});

// A save (POST/PATCH/PUT/DELETE) that ended without a clear answer may still have worked:
// reload what's on screen so the user sees the real state next to the error, not a stale page.
api.interceptors.response.use(undefined, (err) => {
  const method = (err?.config?.method || 'get').toLowerCase();
  if (method !== 'get' && isUncertainError(err)) setTimeout(() => queryClient.invalidateQueries(), 1500);
  return Promise.reject(err);
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <DownloadProvider>
            <App />
          </DownloadProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
);

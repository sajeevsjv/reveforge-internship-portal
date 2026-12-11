import { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const { data: user, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/auth/me').then((r) => r.data.user).catch((err) => {
      if (err?.response?.status === 401) return null; // not signed in
      throw err; // server unreachable: retried by React Query, then shown as an error (not as "signed out")
    }),
    staleTime: Infinity,
  });

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    qc.setQueryData(['me'], data.user);
    return data.user;
  };

  // A full page load to /login drops all cached data at once. Clearing the cache while
  // a page is still on screen made that page crash and left a white screen.
  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      window.location.replace('/login');
    }
  };

  // Couldn't check the session because the server is unreachable: say so, with a retry.
  if (error && user === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="card max-w-sm p-6 text-center">
          <img src="/brand/reveforge-logo.png" alt="Reveforge" className="mx-auto mb-5 h-10 w-auto" />
          <h1 className="text-base font-semibold text-ink">Can't reach the server</h1>
          <p className="mt-2 text-sm text-slate-600">{errorMessage(error)}</p>
          <button className="btn-primary mt-5 w-full" disabled={isFetching} onClick={() => refetch()}>
            {isFetching ? 'Trying again…' : 'Try again'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, isAdmin: user?.role === 'admin', login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

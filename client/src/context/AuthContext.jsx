import { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const { data: user, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/auth/me').then((r) => r.data.user).catch(() => null),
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

  return (
    <AuthContext.Provider value={{ user, isLoading, isAdmin: user?.role === 'admin', login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

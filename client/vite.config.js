import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // Dev only: forwards /api to the local backend when VITE_API_URL is not set.
      proxy: { '/api': env.DEV_API_PROXY || 'http://localhost:5000' },
    },
  };
});

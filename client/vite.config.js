import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // In dev, Vite runs on 5173 and passes /api calls to Express on 3000.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});

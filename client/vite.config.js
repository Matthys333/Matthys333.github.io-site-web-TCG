import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En dev, l'API (Express, :3000) et les images sont proxifiées : le navigateur ne voit qu'une seule origine,
// exactement comme en production (cookies de session, CSP et CSRF fonctionnent pareil).
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/Image_TCG': 'http://localhost:3000',
      '/logo_carte.png': 'http://localhost:3000'
    }
  },
  build: { outDir: 'dist', sourcemap: false }
});

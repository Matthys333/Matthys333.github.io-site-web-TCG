// Build « IIFE » utilisé uniquement par le test jsdom (jsdom n'exécute pas les modules ES).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()], publicDir: false, define: { 'process.env.NODE_ENV': '"production"' },
  build: { outDir: 'dist-test', emptyOutDir: true, cssCodeSplit: false, lib: { entry: 'src/main.jsx', name: 'TCG', formats: ['iife'], fileName: () => 'app.js' } }
});

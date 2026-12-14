import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'frontend',
  plugins: [react()],
  server: {
    proxy: { '/api': process.env.BACKEND_PROXY || 'http://127.0.0.1:8000' },
  },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.tsx'],
    globals: true,
    setupFiles: ['src/test-setup.ts'],
  },
});

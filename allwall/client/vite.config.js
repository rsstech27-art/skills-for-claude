import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Проксируем /api на бэкенд-сервер (server/server.js, порт 3000 по умолчанию).
// На Replit оба процесса запускаются в одном репле — фронт на 5173/5000, бэк на 3000.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_URL || 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
});

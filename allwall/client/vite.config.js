import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// calc/layout-engine.js — CommonJS-модуль, общий с сервером (require).
// В dev-режиме Vite не делает CJS-интероп для файлов вне node_modules,
// поэтому оборачиваем его сами: шим module/exports + именованные экспорты.
function cjsCalcInterop() {
  return {
    name: 'cjs-calc-interop',
    enforce: 'pre',
    apply: 'serve',
    transform(code, id) {
      if (!/\/calc\/[^/]+\.js$/.test(id) || id.includes('node_modules')) return null;
      const m = code.match(/module\.exports\s*=\s*\{([\s\S]*?)\}/);
      if (!m) return null;
      const names = m[1]
        .split(',')
        .map((s) => s.split(':')[0].trim())
        .filter((s) => /^[A-Za-z_$][\w$]*$/.test(s));
      return [
        'const module = { exports: {} }; const exports = module.exports;',
        code,
        'export default module.exports;',
        `export { ${names.join(', ')} };`
      ].join('\n');
    }
  };
}

// Проксируем /api на бэкенд-сервер (server/server.js, порт 3000 по умолчанию).
// На Replit оба процесса запускаются в одном репле — фронт на 5173/5000, бэк на 3000.
export default defineConfig({
  plugins: [cjsCalcInterop(), react()],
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

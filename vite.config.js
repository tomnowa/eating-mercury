import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Link previews need full addresses. Vercel provides the live domain at build time.
const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'localhost:4173';
const site = host.startsWith('http')
  ? host.replace(/\/$/, '')
  : `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`;

export default defineConfig({
  appType: 'mpa',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        science: resolve(import.meta.dirname, 'science.html'),
      },
    },
  },
  plugins: [{ name: 'site-url', transformIndexHtml: (html) => html.replaceAll('%SITE%', site) }],
});

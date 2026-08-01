import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig({
  plugins: [tailwindcss(), svelte()],
  resolve: {
    alias: {
      '$lib': resolve('./src/lib'),
      '$pages': resolve('./src/pages'),
      '@spotstream/shared': resolve('../shared/dist'),
      '@spotstream/shared/types': resolve('../shared/dist/types/index.js'),
      '@spotstream/shared/schemas': resolve('../shared/dist/schemas/index.js'),
      '@spotstream/shared/constants': resolve('../shared/dist/constants/index.js'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});

import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { wsVitePlugin } from './src/lib/vite-plugin-ws';

export default defineConfig({
  plugins: [tailwindcss(), wsVitePlugin(), sveltekit()],
  server: {
    port: 3000,
    strictPort: false,
  },
  ssr: {
    noExternal: ['@spotstream/shared'],
  },
});

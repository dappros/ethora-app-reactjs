// The community pages' chat (src/community-client), built next to the web app.
// Plain file names and relative addresses: the API serves the folder under
// whatever address the community has.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react()],
  publicDir: false,
  logLevel: 'warn',
  define: { 'process.env': {}, 'process.env.NODE_ENV': JSON.stringify('production'), global: 'globalThis' },
  build: {
    outDir: 'dist/community-client',
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: 'src/community-client/main.tsx',
      output: { entryFileNames: 'chat.js', chunkFileNames: 'c-[hash].js', assetFileNames: (a) => (a.names?.[0]?.endsWith('.css') ? 'chat.css' : 'a-[hash][extname]') },
    },
  },
});

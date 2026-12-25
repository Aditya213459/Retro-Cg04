import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: Vite proxies API + Socket.IO to the game server (port 3001) so the
// browser only ever talks to relative URLs on the preview origin.
// Production: the built client is served by the same Node process (see
// server/index.ts), so one port handles everything.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
      '/socket.io': { target: 'http://127.0.0.1:3001', ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1200 },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Reachable from phones on the same Wi-Fi for testing (http://<this computer's IP>:5173).
    host: true,
    // Screens and server look like one website, so the login cookie just works.
    proxy: { '/api': 'http://localhost:4000' },
  },
});

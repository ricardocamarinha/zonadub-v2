import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Code splitting: React, Firebase e Leaflet em chunks separados e cacheáveis.
// Só a Home entra no bundle inicial; abas secundárias e folhas são
// React.lazy no App e baixam na primeira abertura de cada uma.
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'scheduler'],
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage'],
          leaflet: ['leaflet'],
        },
      },
    },
  },
});

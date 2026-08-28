import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const gKey = process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY || process.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || process.env.VITE_GOOGLE_MAPS_PLATFORM_KEY || '';

export default defineConfig(() => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: true as const,
      hmr: {
        host: '0.0.0.0',
      },
    },
    plugins: [react()],
    esbuild: {
      drop: ['console' as const, 'debugger' as const],
    },
    define: {
      'process.env.GOOGLE_MAPS_PLATFORM_KEY': JSON.stringify(gKey),
      'process.env.GOOGLE_MAPS_PLATFORM_API_KEY': JSON.stringify(gKey),
      'import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY': JSON.stringify(gKey),
      'import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_KEY': JSON.stringify(gKey),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'react-router-dom', 'motion'],
    }
  };
});


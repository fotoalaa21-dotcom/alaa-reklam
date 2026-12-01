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
      hmr: false,
      ws: false as const,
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
    },
    optimizeDeps: {
      entries: ['index.html'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router-dom',
        'lucide-react',
        'clsx',
        'tailwind-merge',
      ],
      holdUntilCrawlEnd: false,
    },
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router') || id.includes('/scheduler/')) {
                return 'vendor-react';
              }
              if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                return 'vendor-firebase';
              }
              if (id.includes('/recharts/') || id.includes('/d3-')) {
                return 'vendor-charts';
              }
              if (id.includes('/motion/') || id.includes('/framer-motion/')) {
                return 'vendor-motion';
              }
              if (id.includes('/jspdf') || id.includes('/html2canvas') || id.includes('/jsbarcode') || id.includes('/qrcode')) {
                return 'vendor-pdf';
              }
              if (id.includes('/xlsx')) {
                return 'vendor-xlsx';
              }
              if (id.includes('/lucide-react')) {
                return 'vendor-icons';
              }
            }
          },
        },
      },
    },
  };
});


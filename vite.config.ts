import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const gKey = process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY || process.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY || process.env.VITE_GOOGLE_MAPS_PLATFORM_KEY || '';

function fontAwesomeFontDisplaySwap(): Plugin {
  return {
    name: 'fontawesome-font-display-swap',
    enforce: 'pre',
    transform(code, id) {
      if (id.includes('@fortawesome/fontawesome-free') && id.endsWith('.css')) {
        return {
          code: code.replace(/font-display\s*:\s*block/gi, 'font-display:swap'),
          map: null,
        };
      }
      return null;
    },
  };
}

export default defineConfig(({ command }) => {
  return {
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      allowedHosts: true as const,
      hmr: false,
      ws: false as const,
    },
    plugins: [fontAwesomeFontDisplaySwap(), react()],
    esbuild: command === 'build'
      ? { drop: ['console' as const, 'debugger' as const] }
      : undefined,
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
      holdUntilCrawlEnd: true,
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router-dom',
        'react-helmet-async',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/analytics',
        'firebase/messaging',
        'firebase/storage',
        'motion/react',
        'lucide-react',
        'clsx',
        'tailwind-merge',
        'class-variance-authority',
        'canvas-confetti',
        '@vapi-ai/web',
        '@vis.gl/react-google-maps',
        '@met4citizen/talkinghead',
        '@google/genai',
        'html2canvas',
        'jsbarcode',
        'jspdf',
        'qrcode',
        'recharts',
        'three',
        'three/addons/controls/OrbitControls.js',
        'three/addons/environments/RoomEnvironment.js',
        'three/addons/loaders/GLTFLoader.js',
        'three/addons/utils/SkeletonUtils.js',
        'xlsx',
      ],
    },
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 900,
      modulePreload: {
        resolveDependencies(_filename, deps) {
          return deps.filter(
            (dep) =>
              !dep.includes('vendor-pdf') &&
              !dep.includes('vendor-charts') &&
              !dep.includes('vendor-three') &&
              !dep.includes('vendor-vapi') &&
              !dep.includes('vendor-xlsx') &&
              !dep.includes('vendor-genai')
          );
        },
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Pin Rollup/Vite virtual runtime helpers & tiny UI utilities to core vendor-react
            // so lazy heavy chunks (vendor-pdf, vendor-charts) are NEVER pulled into entry
            if (
              id.includes('vite/preload-helper') ||
              id.includes('commonjsHelpers') ||
              id.includes('/clsx/') ||
              id.includes('/tailwind-merge/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('node_modules')) {
              if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router') || id.includes('/scheduler/')) {
                return 'vendor-react';
              }
              if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                return 'vendor-firebase';
              }
              if (id.includes('/@google/genai')) {
                return 'vendor-genai';
              }
              if (id.includes('/recharts/') || id.includes('/d3-') || id.includes('/victory-vendor/')) {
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
              if (id.includes('/three/') || id.includes('/@react-three/') || id.includes('/three-stdlib/') || id.includes('/troika-')) {
                return 'vendor-three';
              }
              if (id.includes('/@vapi-ai/') || id.includes('/@daily-co/')) {
                return 'vendor-vapi';
              }
              if (id.includes('/lucide-react')) {
                return 'vendor-icons';
              }
            }
            // Split large, independently cacheable static data & i18n bundles out of main entry chunk
            if (
              id.endsWith('/constants.ts') ||
              id.endsWith('/utils/cloudinaryCatalogUrls.json') ||
              id.endsWith('/utils/productImageHelper.ts') ||
              id.endsWith('/ratings.ts')
            ) {
              return 'catalog-data';
            }
            if (
              id.endsWith('/translations.ts') ||
              id.endsWith('/src/utils/translations.ts')
            ) {
              return 'app-i18n';
            }
          },
        },
      },
    },
  };
});


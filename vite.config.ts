import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { resolve } from 'path'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    // When VITE_USE_MOCK=false in dev, forward API calls to a local OperationAPIs instance.
    proxy: {
      '/api': { target: 'http://localhost:5000', changeOrigin: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    minify: 'esbuild',
    outDir: resolve(__dirname, 'dist'),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@mui/x-data-grid')) return 'datagrid'
        },
      },
    },
  },
})

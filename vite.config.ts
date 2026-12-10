import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// "portable" makes one HTML file that runs straight from a USB stick.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'portable' ? [viteSingleFile()] : [])],
  build: { target: 'chrome109', outDir: mode === 'portable' ? 'dist-portable' : 'dist', chunkSizeWarningLimit: 4000 },
  server: { port: 5199, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
}))

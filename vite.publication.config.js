import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
export default defineConfig({
  base: '/publication-static/',
  plugins: [vue()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  build: { outDir: 'dist-publication', rollupOptions: { input: path.resolve(import.meta.dirname, 'publication.html') } }
})

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths let the same build work on GitHub Pages (https://user.github.io/repo-name/),
  // a custom domain, or any static host. Override with VITE_BASE_PATH if you need an absolute base.
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react(), tailwindcss()],
  // The main bundle (React + Framer Motion + the app) is ~165 kB gzipped; the viewer, slideshow,
  // map, zip, video, collage and editor tools are split into chunks that load on demand. The largest,
  // face recognition (~1.3 MB, TensorFlow.js included), loads only when an editor starts a face scan.
  build: { chunkSizeWarningLimit: 1400 },
});

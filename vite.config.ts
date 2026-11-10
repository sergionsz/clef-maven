/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';

// Optional HTTPS for testing on a phone over the LAN (the mic needs a secure context).
// `npm run dev:phone` creates a self-signed cert in .cert/ and sets DEV_HTTPS=1.
const https =
  process.env.DEV_HTTPS === '1' && fs.existsSync('.cert/key.pem')
    ? { key: fs.readFileSync('.cert/key.pem'), cert: fs.readFileSync('.cert/cert.pem') }
    : undefined;

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  server: { https, host: https ? true : undefined },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Bass Reading Trainer',
        short_name: 'Bass Reader',
        description: 'Learn to read bass clef by playing a real bass.',
        theme_color: '#1b1d23',
        background_color: '#1b1d23',
        display: 'standalone',
        orientation: 'any',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'] },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
  },
});

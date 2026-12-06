import type { HtmlTagDescriptor } from 'vite'

import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = '/training-diary/'

// Размеры экранов iPhone в портретной ориентации и плотность пикселей для заставок iOS.
const iphoneScreens = [
  [320, 568, 2],
  [360, 780, 3],
  [375, 667, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 736, 3],
  [414, 896, 2],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
] as const

const iphoneStartupImages = iphoneScreens.flatMap(([width, height, scale]) => {
  const screen = `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${scale})`
  const variants = [
    { orientation: 'portrait', size: `${width * scale}x${height * scale}` },
    { orientation: 'landscape', size: `${height * scale}x${width * scale}` },
  ]

  return variants.map(({ orientation, size }): HtmlTagDescriptor => ({
    tag: 'link',
    attrs: {
      rel: 'apple-touch-startup-image',
      href: `${base}startup/${size}.png`,
      media: `${screen} and (orientation: ${orientation})`,
    },
  }))
})

export default defineConfig({
  base,
  plugins: [
    react(),
    { name: 'iphone-startup-images', transformIndexHtml: () => iphoneStartupImages },
    VitePWA({
      injectRegister: false,
      registerType: 'prompt',
      includeManifestIcons: false,
      manifest: {
        id: base,
        name: 'Дневник тренировок',
        short_name: 'Тренировки',
        lang: 'ru',
        start_url: base,
        scope: base,
        display: 'standalone',
        theme_color: '#111827',
        background_color: '#111827',
        icons: [
          { src: 'icons/app-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/app-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        clientsClaim: true,
        globPatterns: ['**/*.{html,js,css,png,svg,webp,woff2,webmanifest}'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('src', import.meta.url)),
    },
  },
})

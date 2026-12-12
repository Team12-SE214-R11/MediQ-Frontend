import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    allowedHosts: ['.ts.net'],
    proxy: {
      // Spring Boot backend (port 8080) and MinIO public bucket (port 9000).
      '/api/v1': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/media/avatars/': {
        target: 'http://localhost:9000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/media\/avatars\//, '/mediq-public/avatars/'),
        configure: (proxy) => {
          // Avatar công khai không gửi token ứng dụng tới MinIO, giống gateway Nginx.
          proxy.on('proxyReq', (request) => request.removeHeader('authorization'))
        },
      },
      '/media/content/': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})

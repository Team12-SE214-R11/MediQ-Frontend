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
      // Ảnh nội dung do Spring phục vụ (kiểm tra quyền trong PostgreSQL), giống nginx của backend.
      '/media/content': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      // Chỉ avatar đọc ẩn danh thẳng từ MinIO.
      '/media/avatars': {
        target: 'http://localhost:9000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/media\/avatars/, '/mediq-public/avatars'),
      },
    },
  },
})

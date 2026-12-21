import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/inference/**', '**/.tools/**', '**/*service-account*.json', '**/*serviceAccount*.json'] } },
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/@firebase/firestore/')) return 'firebase-firestore'
          if (id.includes('/@firebase/auth/')) return 'firebase-auth'
          if (id.includes('/@firebase/storage/')) return 'firebase-storage'
          if (id.includes('/node_modules/@firebase/')) return 'firebase-core'
          if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'react-vendor'
        }
      }
    }
  }
})

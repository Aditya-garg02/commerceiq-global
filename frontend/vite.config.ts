import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type ProxyOptions } from 'vite'

const proxy: Record<string, ProxyOptions> = {
  '/api': {
    target: process.env.COMMERCEIQ_API_ORIGIN ?? 'http://127.0.0.1:8000',
    changeOrigin: true,
    configure(server) {
      server.on('error', (_error, _request, response) => {
        if (
          !response ||
          !('writeHead' in response) ||
          response.headersSent ||
          response.writableEnded
        )
          return

        response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' }).end(
          JSON.stringify({
            detail: 'CommerceIQ could not reach the API. Start the FastAPI backend and try again.',
          }),
        )
      })
    },
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, proxy },
})

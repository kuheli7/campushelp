import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// BASE_PATH is set by the GitHub Pages workflow (for example /campushelp/). Locally it is /.
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  build: { rolldownOptions: { input: ['index.html', 'mobile.html', 'live.html'] } },
  server: { host: '127.0.0.1', port: 5188, strictPort: true },
})

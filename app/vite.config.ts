import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// De site draait op GitHub Pages onder /trajectomgeving/.
export default defineConfig({
  base: '/trajectomgeving/',
  plugins: [react()],
})

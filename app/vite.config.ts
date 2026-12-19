import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// De site draait op GitHub Pages met een eigen domein (testsite: traject-test.vineastaf.nl), dus vanaf de wortel.
export default defineConfig({
  base: '/',
  plugins: [react()],
})

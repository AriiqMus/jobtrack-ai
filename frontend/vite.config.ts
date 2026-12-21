/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Matches "paths" in tsconfig: import from src/ as @/…
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    environment: 'jsdom', // a simulated browser DOM for component tests
    globals: true, // describe/it/expect without imports; lets Testing Library clean up after each test
    setupFiles: './src/test/setup.ts',
  },
})

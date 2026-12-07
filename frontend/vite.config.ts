/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom', // a simulated browser DOM for component tests
    globals: true, // describe/it/expect without imports; lets Testing Library clean up after each test
    setupFiles: './src/test/setup.ts',
  },
})

// Adds DOM matchers such as toBeInTheDocument() to Vitest's expect().
//
// Registered explicitly on the ESM `expect` instead of importing
// '@testing-library/jest-dom/vitest' at runtime: that entry point is CommonJS and
// calls require('vitest'), which can load a second copy of Vitest, so the matchers
// end up on an expect() the tests never use ("Invalid Chai property").
import type {} from '@testing-library/jest-dom/vitest' // types only, erased at runtime
import * as matchers from '@testing-library/jest-dom/matchers'
import { afterAll, afterEach, beforeAll, expect } from 'vitest'
import { clearToken } from '@/api/token'
import { server } from './server'

expect.extend(matchers)

// jsdom lacks a few browser APIs that Radix menus, selects and dialogs call. No-op stand-ins
// are enough: tests check what the user sees, not pointer capture or scrolling.
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.releasePointerCapture = () => {}
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// The fake API (see server.ts). 'error' makes any request without a handler fail the test,
// so a test can never silently reach a real server or skip a call it should have mocked.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  server.resetHandlers() // drop the handlers this test added
  clearToken() // also resets the in-memory session-end reason
  localStorage.clear() // no token or other state carries over to the next test
  sessionStorage.clear() // nor an edit draft
})
afterAll(() => server.close())

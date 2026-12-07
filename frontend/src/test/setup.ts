// Adds DOM matchers such as toBeInTheDocument() to Vitest's expect().
//
// Registered explicitly on the ESM `expect` instead of importing
// '@testing-library/jest-dom/vitest' at runtime: that entry point is CommonJS and
// calls require('vitest'), which can load a second copy of Vitest, so the matchers
// end up on an expect() the tests never use ("Invalid Chai property").
import type {} from '@testing-library/jest-dom/vitest' // types only, erased at runtime
import * as matchers from '@testing-library/jest-dom/matchers'
import { expect } from 'vitest'

expect.extend(matchers)

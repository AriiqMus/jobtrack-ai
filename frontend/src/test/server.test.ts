import { http, HttpResponse } from 'msw'
import { apiUrl, server } from './server'

it('intercepts API calls in tests', async () => {
  server.use(http.get(apiUrl('/health'), () => HttpResponse.json({ status: 'ok' })))

  const response = await fetch(apiUrl('/health'))

  expect(await response.json()).toEqual({ status: 'ok' })
})

// Every other test relies on this: a request nobody mocked must fail loudly, never reach a
// real server. MSW reports it with console.error and rejects the fetch.
it('fails a request that has no handler', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

  await expect(fetch(apiUrl('/not-mocked'))).rejects.toThrow()
  expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('/not-mocked'))

  consoleError.mockRestore()
})

import { clearToken, getToken, setToken, subscribeToken, TOKEN_KEY } from './token'

it('stores, reads and clears the token', () => {
  setToken('t1')
  expect(getToken()).toBe('t1')

  clearToken()
  expect(getToken()).toBeNull()
})

it('notifies subscribers on set and clear', () => {
  const listener = vi.fn()
  const unsubscribe = subscribeToken(listener)

  setToken('t1')
  clearToken()

  expect(listener).toHaveBeenCalledTimes(2)
  unsubscribe()
})

it('notifies subscribers when another tab changes the token', () => {
  const listener = vi.fn()
  const unsubscribe = subscribeToken(listener)

  // The browser fires 'storage' in *other* tabs when one tab changes localStorage.
  window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: null }))
  window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'x' }))

  expect(listener).toHaveBeenCalledTimes(1)
  unsubscribe()
})

it('notifies subscribers when another tab clears all storage', () => {
  const listener = vi.fn()
  const unsubscribe = subscribeToken(listener)

  // localStorage.clear() (or "Clear site data") in another tab arrives with key: null.
  window.dispatchEvent(new StorageEvent('storage', { key: null }))

  expect(listener).toHaveBeenCalledTimes(1)
  unsubscribe()
})

it('stops notifying after unsubscribe', () => {
  const listener = vi.fn()
  const unsubscribe = subscribeToken(listener)

  unsubscribe()
  setToken('t1')
  window.dispatchEvent(new StorageEvent('storage', { key: TOKEN_KEY, newValue: 't1' }))

  expect(listener).not.toHaveBeenCalled()
})

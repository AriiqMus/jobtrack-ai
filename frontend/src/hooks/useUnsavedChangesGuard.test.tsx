import { screen } from '@testing-library/react'
import { useState } from 'react'
import { clearToken, setToken } from '@/api/token'
import { getUnsavedChanges, setUnsavedChanges } from '@/lib/unsavedChanges'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard'

afterEach(() => {
  setUnsavedChanges(null)
  clearToken()
})

function Guarded({ active }: { active: boolean }) {
  useUnsavedChangesGuard({ active, label: 'Grab, Backend Engineer' })
  return <p>guarded</p>
}

/** The guard, with buttons to make it dirty or clean and to unmount it. */
function Harness() {
  const [active, setActive] = useState(false)
  const [shown, setShown] = useState(true)
  return (
    <>
      {shown && <Guarded active={active} />}
      <button onClick={() => setActive((a) => !a)}>toggle</button>
      <button onClick={() => setShown(false)}>unmount</button>
    </>
  )
}

/** Dispatches beforeunload and reports whether the page asked to stay. */
function unloadPrevented() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

it('prevents beforeunload only while dirty', async () => {
  setToken('t-ann')
  const { user } = renderWithProviders(<Harness />)
  expect(unloadPrevented()).toBe(false)

  await user.click(screen.getByRole('button', { name: 'toggle' }))
  expect(unloadPrevented()).toBe(true)

  await user.click(screen.getByRole('button', { name: 'toggle' }))
  expect(unloadPrevented()).toBe(false)
})

it('publishes the dirty form for Log out, and clears it when clean or gone', async () => {
  setToken('t-ann')
  const { user } = renderWithProviders(<Harness />)
  expect(getUnsavedChanges()).toBeNull()

  await user.click(screen.getByRole('button', { name: 'toggle' }))
  expect(getUnsavedChanges()?.label).toBe('Grab, Backend Engineer')

  await user.click(screen.getByRole('button', { name: 'toggle' }))
  expect(getUnsavedChanges()).toBeNull()

  await user.click(screen.getByRole('button', { name: 'toggle' }))
  expect(getUnsavedChanges()).not.toBeNull()
  await user.click(screen.getByRole('button', { name: 'unmount' }))
  expect(screen.queryByText('guarded')).not.toBeInTheDocument()
  expect(getUnsavedChanges()).toBeNull()
})

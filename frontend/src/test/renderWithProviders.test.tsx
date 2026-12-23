import { screen } from '@testing-library/react'
import { useBlocker, useLocation } from 'react-router'
import { renderWithProviders } from './renderWithProviders'

it('renders inside a data router, so useBlocker works', () => {
  function BlockerProbe() {
    const blocker = useBlocker(false)
    return <p>blocker {blocker.state}</p>
  }
  renderWithProviders(<BlockerProbe />)

  expect(screen.getByText('blocker unblocked')).toBeInTheDocument()
})

it('still starts at the given route and state', () => {
  function Where() {
    const location = useLocation()
    const x = (location.state as { x?: number } | null)?.x
    return <p>{`${location.pathname + location.search} ${String(x)}`}</p>
  }
  renderWithProviders(<Where />, { route: '/a?b=1', state: { x: 7 } })

  expect(screen.getByText('/a?b=1 7')).toBeInTheDocument()
})

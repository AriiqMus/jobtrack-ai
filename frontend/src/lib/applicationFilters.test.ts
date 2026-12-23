import { parseTableParams, toSearchParams } from './applicationFilters'

const parse = (query: string) => parseTableParams(new URLSearchParams(query))

describe('parseTableParams', () => {
  it('reads valid params from the URL', () => {
    expect(
      parse(
        'status=Offer&source=Referral&ordering=company&page=3&date_from=2026-11-01&date_to=2026-12-01',
      ),
    ).toEqual({
      status: 'Offer',
      source: 'Referral',
      ordering: 'company',
      page: 3,
      date_from: '2026-11-01',
      date_to: '2026-12-01',
    })
  })

  it('uses the defaults for an empty URL', () => {
    expect(parse('')).toEqual({ ordering: '-updated_at', page: 1 })
  })

  it('drops invalid values', () => {
    expect(parse('status=Nope&page=-3&ordering=salary&date_from=2026-13-40')).toEqual({
      ordering: '-updated_at',
      page: 1,
    })
  })

  it('drops dates that match the pattern but do not exist', () => {
    expect(parse('date_from=2026-02-30').date_from).toBeUndefined()
  })

  it('drops a page that is not a whole number', () => {
    expect(parse('page=2.5').page).toBe(1)
    expect(parse('page=abc').page).toBe(1)
  })

  it('accepts descending orderings', () => {
    expect(parse('ordering=-date_applied').ordering).toBe('-date_applied')
  })

  it('drops date_to before date_from', () => {
    expect(parse('date_from=2026-12-10&date_to=2026-12-01')).toEqual({
      ordering: '-updated_at',
      page: 1,
      date_from: '2026-12-10',
    })
  })

  it('trims search and drops it when blank', () => {
    expect(parse('search=%20%20').search).toBeUndefined()
    expect(parse('search=%20grab%20').search).toBe('grab')
  })

  it('cuts search to 100 characters', () => {
    expect(parse('search=' + 'a'.repeat(150)).search).toHaveLength(100)
  })
})

describe('toSearchParams', () => {
  it('round-trips and omits defaults', () => {
    expect(toSearchParams({ ordering: '-updated_at', page: 1 }).toString()).toBe('view=table')
    expect(toSearchParams({ search: 'grab', ordering: 'company', page: 2 }).toString()).toBe(
      'view=table&search=grab&ordering=company&page=2',
    )
  })

  it('reads back what it writes', () => {
    const params = {
      search: 'data engineer',
      status: 'Applied' as const,
      source: 'Company site' as const,
      date_from: '2026-11-01',
      date_to: '2026-12-01',
      ordering: '-company' as const,
      page: 4,
    }
    expect(parseTableParams(toSearchParams(params))).toEqual(params)
  })
})

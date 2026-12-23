/** Display rules for an application's fields on the detail page (spec D8). */

const rm = (n: number) => n.toLocaleString('en-MY')

/**
 * "RM 6,000 – 8,000 / month"; one end alone reads "From RM 6,000 / month" or
 * "Up to RM 8,000 / month"; null when neither is set. 0 is a real amount.
 */
export function formatSalary(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) {
    return min === max ? `RM ${rm(min)} / month` : `RM ${rm(min)} – ${rm(max)} / month`
  }
  if (min !== null) return `From RM ${rm(min)} / month`
  if (max !== null) return `Up to RM ${rm(max)} / month`
  return null
}

/**
 * The link itself if it's a valid http(s) URL, otherwise null. Only these become clickable:
 * a "javascript:" link would run code, and "grab.com" would resolve as a path in this app.
 */
export function httpUrlOrNull(url: string | null): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null
  try {
    new URL(url)
    return url
  } catch {
    return null
  }
}

const FOLD_CHARS = 600
const FOLD_LINES = 8

/** The one rule for "Show more": over 600 characters or over 8 lines. */
export function needsFolding(text: string): boolean {
  return text.length > FOLD_CHARS || text.split(/\r\n|\r|\n/).length > FOLD_LINES
}

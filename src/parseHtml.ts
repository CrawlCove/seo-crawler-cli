import * as cheerio from 'cheerio'

export interface ParsedHtml {
  title: string | null
  metaDescription: string | null
  h1Count: number
  canonical: string | null
  robotsMeta: string | null
  googlebotMeta: string | null
  /** Absolute URLs, deduped, resolved against the page's <base href>, or its own address. */
  links: string[]
}

/** Parse a page's HTML for the fields the CLI's checks need. Malformed HTML is tolerated (cheerio, like a browser, does best-effort parsing). */
export function parseHtml(html: string, pageUrl: string): ParsedHtml {
  const $ = cheerio.load(html)
  // Relative links start from <base href> when the page has one, as in a browser.
  const baseHref = $('base[href]').first().attr('href')
  const base = baseHref === undefined ? null : resolveUrl(baseHref, pageUrl)
  const baseUrl = base !== null && /^https?:/.test(base) ? base : pageUrl

  const title = $('title').first().text().trim() || null
  const metaDescription =
    $('meta[name="description" i]').first().attr('content')?.trim() || null
  const h1Count = $('h1').length
  const canonicalHref = $('link[rel="canonical" i]').first().attr('href')
  const canonical = canonicalHref ? resolveUrl(canonicalHref, baseUrl) : null
  // A plugin and a theme can each write one, and the second may be the noindex.
  const metas = (name: string): string | null =>
    $(`meta[name="${name}" i]`)
      .map((_, el) => $(el).attr('content')?.trim().toLowerCase())
      .get()
      .filter((content) => content !== '')
      .join(', ') || null
  const robotsMeta = metas('robots')
  const googlebotMeta = metas('googlebot')

  const links = new Set<string>()
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')
    if (!href) return
    const resolved = resolveUrl(href, baseUrl)
    if (resolved) links.add(resolved)
  })

  return { title, metaDescription, h1Count, canonical, robotsMeta, googlebotMeta, links: [...links] }
}

function resolveUrl(href: string, baseUrl: string): string | null {
  const trimmed = href.trim()
  if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:')) {
    return null
  }
  try {
    const resolved = new URL(trimmed, baseUrl)
    resolved.hash = ''
    return resolved.toString()
  } catch {
    return null
  }
}

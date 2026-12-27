import { headerSaysNoindex, metaSaysNoindex, noindexHeaderEverywhere } from './noindex.js'
import type { CheckSummary, FailOnCheck, PageResult } from './types.js'

export type { CheckSummary } from './types.js'

/** A redirect chain is 2+ hops. A single redirect (old URL -> canonical new URL) is normal and not flagged. */
const REDIRECT_CHAIN_MIN_HOPS = 2

/**
 * Answers that turn this crawler away and say nothing about the page: a login (401), a firewall
 * (403, or 418 from some) and "too many requests" (429). People, and often Google, still get in.
 */
const REFUSED = [401, 403, 418, 429]

export function isRefused(page: Pick<PageResult, 'statusCode'>): boolean {
  return page.statusCode !== null && REFUSED.includes(page.statusCode)
}

/** A page that answered with an error or not at all, and did not merely refuse us. */
export function isBroken(page: Pick<PageResult, 'statusCode' | 'fetchError'>): boolean {
  return page.fetchError !== null || (page.statusCode !== null && page.statusCode >= 400 && !isRefused(page))
}

/**
 * Count each category's issues across a crawl's pages.
 *
 * A broken link is counted ONCE: a link from a crawled page to a URL that failed
 * counts on the linking page, and the failed page itself only adds one when no
 * crawled page links to it (the seed, or a URL found only in the sitemap).
 * Before 1.2.0 both were counted, so one dead link read as "broken links: 2".
 * A page that refused us is not broken; the crawl lists it in `refused`.
 * Missing titles and noindex count only pages that answered 2xx: an error page's
 * title or robots meta (a 404 template with noindex, say) says nothing about a
 * page you want indexed, and the dead link is already counted. A linked PDF,
 * image or feed has no title to miss, so only HTML pages (`h1Count` is null for
 * everything else) count as missing one.
 */
export function summarizeChecks(result: { pages: readonly PageResult[] }): CheckSummary {
  let brokenLinks = 0
  let missingTitles = 0
  let noindex = 0
  let redirectChains = 0

  const everywhere = noindexHeaderEverywhere(result.pages)
  const linkedBroken = new Set<string>()
  for (const page of result.pages) for (const href of page.brokenInternalLinks) linkedBroken.add(href)

  for (const page of result.pages) {
    brokenLinks += page.brokenInternalLinks.length
    if (isBroken(page) && !linkedBroken.has(page.url)) brokenLinks += 1
    const ok = page.statusCode !== null && page.statusCode >= 200 && page.statusCode < 300
    if (ok && page.h1Count !== null && (!page.title || page.title.trim() === '')) missingTitles += 1
    // A PDF or feed with the header was hidden on purpose, so only HTML pages count.
    if (ok && (metaSaysNoindex(page) || (!everywhere && page.h1Count !== null && headerSaysNoindex(page.xRobotsTag)))) noindex += 1
    if (page.redirectHops >= REDIRECT_CHAIN_MIN_HOPS) redirectChains += 1
  }

  return { brokenLinks, missingTitles, noindex, redirectChains }
}

const CHECK_TO_SUMMARY_KEY: Record<FailOnCheck, keyof CheckSummary> = {
  'broken-links': 'brokenLinks',
  'missing-titles': 'missingTitles',
  noindex: 'noindex',
  'redirect-chains': 'redirectChains'
}

/**
 * Whether the crawl should exit non-zero: true when the total count across
 * every selected `failOn` category is >= threshold.
 */
export function shouldFail(
  summary: CheckSummary,
  failOn: readonly FailOnCheck[],
  threshold: number
): boolean {
  const total = failOn.reduce((sum, check) => sum + summary[CHECK_TO_SUMMARY_KEY[check]], 0)
  return total >= threshold
}

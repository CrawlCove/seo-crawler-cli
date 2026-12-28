import robotsParserModule from 'robots-parser'
import { NO_LANGUAGE } from './fetchPage.js'

/** robots-parser ships a CommonJS default export; its .d.ts does not resolve to a callable under Node16 ESM resolution, so type the call ourselves. */
interface RobotsTxtParser {
  isAllowed(url: string, ua?: string): boolean | undefined
}
const robotsParser = robotsParserModule as unknown as (url: string, body: string) => RobotsTxtParser

/** The parsed robots.txt rules for one origin. */
export interface RobotsRules {
  /** True when `url` (same origin as the rules) may be fetched. */
  isAllowed: (url: string) => boolean
  /** HTTP status of the robots.txt fetch, or null on a transport error. */
  status: number | null
  /** Why the rules are what they are. Printed on stderr so a surprising result can be explained. */
  source: 'parsed' | 'not-found-allow-all' | 'no-rules-allow-all' | 'server-error-disallow-all' | 'fetch-error-disallow-all' | 'ignored'
  /** What went wrong when the site could not be reached at all, such as ECONNREFUSED. */
  error?: string
}

/** What `--ignore-robots` produces: every URL allowed, nothing fetched. */
export const ROBOTS_IGNORED: RobotsRules = { isAllowed: () => true, status: null, source: 'ignored' }

const ROBOTS_REDIRECT_LIMIT = 5

/**
 * Fetch and parse `${origin}/robots.txt` with the same defaults the Crawl Cove
 * desktop app uses, so the CLI and the app agree on what a site permits:
 *   - 404 / 410              -> allow all (no robots.txt published)
 *   - 5xx                    -> disallow all (an unhealthy origin is off-limits)
 *   - transport error        -> disallow all
 *   - other 4xx / empty body -> allow all (no rules to apply)
 *
 * User-agent groups are matched on the product token before the `/`
 * (`crawlcove-cli/1.0 (...)` matches `User-agent: crawlcove-cli`), falling
 * back to the `*` group, as RFC 9309 §2.2.1 says.
 */
export async function loadRobots(
  origin: string,
  opts: { userAgent: string; timeoutMs: number }
): Promise<RobotsRules> {
  const robotsUrl = `${origin}/robots.txt`
  let res: RobotsResponse
  try {
    res = await fetchFollowingRedirects(robotsUrl, opts)
  } catch (err) {
    return { isAllowed: () => false, status: null, source: 'fetch-error-disallow-all', error: reason(err, opts.timeoutMs) }
  }

  if (res.status === 404 || res.status === 410) {
    return { isAllowed: () => true, status: res.status, source: 'not-found-allow-all' }
  }
  if (res.status >= 500) {
    return { isAllowed: () => false, status: res.status, source: 'server-error-disallow-all' }
  }
  const { body } = res
  if (body.trim() === '') {
    return { isAllowed: () => true, status: res.status, source: 'no-rules-allow-all' }
  }

  const parser = robotsParser(robotsUrl, onlyRules(body))
  return {
    // `?? true`: the parser has no opinion on a URL off its own origin; the
    // crawler only asks about same-origin URLs, so this is a defensive default.
    isAllowed: (url) => parser.isAllowed(url, opts.userAgent) ?? true,
    status: res.status,
    source: 'parsed'
  }
}

/**
 * The file with every line that is not User-agent, Allow or Disallow emptied. Such a line
 * does not end a list of user agents (RFC 9309, 2.2.4), but robots-parser ends one at a
 * Crawl-delay or Sitemap line, and then a rule meant for both crawlers reaches only the second.
 */
export function onlyRules(body: string): string {
  let open = false
  const lines = body.split(/\r\n|\r|\n/).map((raw) => {
    const field = /^\uFEFF?\s*(user-agent|allow|disallow)\s*:/i.exec(raw)?.[1]
    if (field === undefined) return ''
    open = field.toLowerCase() === 'user-agent'
    return raw
  })
  // A last group without a rule may fetch everything; robots-parser would forget it and use *.
  if (open) lines.push('Disallow:')
  return lines.join('\n')
}

/** Node hides the useful part of a failed fetch in `cause`. */
function reason(err: unknown, timeoutMs: number): string {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string } }
  if (e?.name === 'AbortError') return `no answer within ${timeoutMs} ms`
  return e?.cause?.code ?? e?.cause?.message ?? e?.message ?? 'fetch failed'
}

interface RobotsResponse {
  status: number
  /** Empty unless the answer was 2xx. */
  body: string
}

async function fetchFollowingRedirects(
  url: string,
  opts: { userAgent: string; timeoutMs: number }
): Promise<RobotsResponse> {
  let current = url
  for (let hop = 0; ; hop++) {
    const controller = new AbortController()
    // Covers the body too, and no body is ever left unread: see fetchPage.
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs)
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        headers: { 'user-agent': opts.userAgent, 'accept-language': NO_LANGUAGE },
        signal: controller.signal
      })
      const body = res.ok ? await res.text() : ''
      if (!res.ok) await res.body?.cancel()
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location && hop < ROBOTS_REDIRECT_LIMIT) {
        current = new URL(location, current).toString()
        continue
      }
      return { status: res.status, body }
    } finally {
      clearTimeout(timer)
    }
  }
}

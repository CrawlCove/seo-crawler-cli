import type { CheckSummary, FailOnCheck, PageResult } from './types.js';
export type { CheckSummary } from './types.js';
export declare function isRefused(page: Pick<PageResult, 'statusCode'>): boolean;
/** A page that answered with an error or not at all, and did not merely refuse us. */
export declare function isBroken(page: Pick<PageResult, 'statusCode' | 'fetchError'>): boolean;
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
export declare function summarizeChecks(result: {
    pages: readonly PageResult[];
}): CheckSummary;
/**
 * Whether the crawl should exit non-zero: true when the total count across
 * every selected `failOn` category is >= threshold.
 */
export declare function shouldFail(summary: CheckSummary, failOn: readonly FailOnCheck[], threshold: number): boolean;

/** One crawled page's result. Field names mirror crawlcove-export-spec's page shape where the CLI checks the same thing, so a consumer already parsing the desktop app's export needs no translation layer. */
export interface PageResult {
    url: string;
    finalUrl: string;
    statusCode: number | null;
    /** Number of redirect hops the URL went through (0 = none). */
    redirectHops: number;
    /** True when this page's own request could not be completed at all (DNS/timeout/connection reset). */
    fetchError: string | null;
    title: string | null;
    titleLength: number | null;
    metaDescription: string | null;
    metaLength: number | null;
    h1Count: number | null;
    canonical: string | null;
    /** Every `<meta name="robots">` on the page, joined with ", ". Google obeys the strictest of them. */
    robotsMeta: string | null;
    /** The same for `<meta name="googlebot">`, which only Google reads. */
    googlebotMeta: string | null;
    /** The X-Robots-Tag response header as sent. */
    xRobotsTag: string | null;
    /** Derived: HTTP 200 and not noindex, by either meta tag or the header. */
    indexable: boolean;
    /** Same-origin links found on the page that this crawl also visited and got an error or no answer for. Pages that refused the crawler are in `refused` instead. */
    brokenInternalLinks: string[];
}
/** Per-category issue counts for one crawl. The CLI decides its exit code on these numbers. */
export interface CheckSummary {
    brokenLinks: number;
    missingTitles: number;
    noindex: number;
    redirectChains: number;
}
/** One crawl's full result set. */
export interface CrawlResult {
    seedUrl: string;
    /** The origin that was crawled. Differs from the start address when that redirects, such as example.com to https://www.example.com. */
    siteOrigin: string;
    /** Where the start address redirected when that is another site. It is not crawled, so only the one page was checked. */
    redirectedOffSite: string | null;
    /** Where the start address redirected when that is a sign-in page or a shop's password page on the same site. The pages behind it were not seen. */
    redirectedToSignIn: string | null;
    crawledAt: string;
    maxPages: number;
    pageCount: number;
    truncated: boolean;
    /** True when robots.txt was not consulted (`--ignore-robots`). */
    robotsIgnored: boolean;
    /** Same-origin URLs discovered but never fetched because robots.txt disallows them for this crawler. */
    robotsBlocked: string[];
    /** Pages that answered 401, 403, 418 or 429: they turned the crawler away, so they were not checked and are not counted as broken. */
    refused: string[];
    /** True when every page sends an X-Robots-Tag noindex. Hosts do that to preview addresses, so `summary.noindex` leaves those out. */
    noindexHeaderEverywhere: boolean;
    /** Issue counts across `pages`, so consumers (crawlcove-action, dashboards) need not re-derive them. */
    summary: CheckSummary;
    pages: PageResult[];
}
/** Which failure categories can trip a non-zero exit code. */
export type FailOnCheck = 'broken-links' | 'missing-titles' | 'noindex' | 'redirect-chains';
export declare const ALL_FAIL_ON_CHECKS: readonly FailOnCheck[];

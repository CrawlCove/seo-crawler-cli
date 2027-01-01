import { type RobotsRules } from './robots.js';
import type { CrawlResult } from './types.js';
export interface CrawlOptions {
    maxPages: number;
    concurrency: number;
    timeoutMs: number;
    userAgent: string;
    /** Skip robots.txt entirely. Off by default; use it only on sites you own or are authorised to crawl. */
    ignoreRobots: boolean;
    now: () => Date;
}
/** Thrown when robots.txt disallows the seed URL itself, so there is nothing the crawl may fetch. */
export declare class SeedBlockedByRobotsError extends Error {
    readonly seedUrl: string;
    /** True when the site never answered, so robots.txt had no say in it. */
    readonly unreachable: boolean;
    constructor(seedUrl: string, robots?: Pick<RobotsRules, 'source' | 'status' | 'error'>);
}
/**
 * The product token `crawlcove-cli` is what robots.txt parsers match on (they
 * truncate at the first `/`), so it never changes. The version tells a site
 * owner which release hit them; the URL is the page written for someone who
 * finds this string in an access log.
 */
export declare const DEFAULT_USER_AGENT: string;
export declare const DEFAULT_CRAWL_OPTIONS: CrawlOptions;
/**
 * Whether two addresses are the same site under another spelling: http or
 * https, with or without www, or another port. A start address may redirect
 * between those. Anywhere else is another site (a login service, a parked
 * domain) that nobody asked to crawl.
 */
export declare function isSameSite(a: string, b: string): boolean;
/** A locked site sends every address to one of these. Shopify's is /password. */
export declare function isSignInPage(url: string): boolean;
/**
 * A link to the crawled site as the crawl reads it: on `origin`, whatever mix of
 * www and http:// the page wrote. Null for a link to another site, or to another
 * port. A site that moved to https often kept http:// in its menu: 47 of 413
 * https sites measured had pages linked no other way, which were never read.
 */
export declare function onThisSite(link: string, origin: string): string | null;
/**
 * Crawl `seedUrl`, following only same-origin links, breadth-first, up to
 * `opts.maxPages`. A start address that redirects to the same site under
 * another spelling (example.com to https://www.example.com) is crawled there. robots.txt is fetched first and a disallowed URL is never
 * fetched (it is listed in `robotsBlocked` instead) unless `opts.ignoreRobots`.
 * Throws SeedBlockedByRobotsError when the seed itself is disallowed.
 */
export declare function crawlSite(seedUrl: string, opts: CrawlOptions): Promise<CrawlResult>;

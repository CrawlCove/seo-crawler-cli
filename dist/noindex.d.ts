import type { PageResult } from './types.js';
type Directives = Pick<PageResult, 'robotsMeta' | 'googlebotMeta' | 'xRobotsTag'>;
/**
 * The X-Robots-Tag header's noindex, for Google or for everyone. A rule can
 * name a crawler ("otherbot: noindex, nofollow"), and that name holds until the
 * next one, because several headers arrive joined with commas.
 */
export declare function headerSaysNoindex(header: string | null | undefined): boolean;
export declare function metaSaysNoindex(page: Directives): boolean;
/** Kept out of Google by a meta tag or the response header. */
export declare function isNoindex(page: Directives): boolean;
/**
 * True when every HTML page that answered sends the noindex header. Vercel and
 * Netlify do that to preview addresses, where it is right: a CI job on a preview
 * must not fail for it. On a live site it hides everything, so the CLI says so.
 */
export declare function noindexHeaderEverywhere(pages: readonly PageResult[]): boolean;
export {};

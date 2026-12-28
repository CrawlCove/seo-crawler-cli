/**
 * Node's fetch sends `accept-language: *` when nothing is set, and some sites
 * cannot read it: rhs.org.uk answered 404 on every page, mozilla.org a redirect.
 * Search engines send no such header. fetch cannot leave it out, but it can be empty.
 */
export declare const NO_LANGUAGE = "";
/**
 * A page's bytes as text, in the encoding the page is written in. `res.text()`
 * always reads UTF-8, so a Shift_JIS or ISO-8859-1 page came out with broken
 * characters in its title and description. Looked for the way a browser does:
 * byte order mark, Content-Type header, then a meta tag near the top. A page
 * that names nothing and is not valid UTF-8 is read as windows-1252.
 */
export declare function decodeHtml(bytes: Uint8Array, contentType: string | null): string;
export interface RawFetchResult {
    finalUrl: string;
    statusCode: number | null;
    redirectHops: number;
    fetchError: string | null;
    contentType: string | null;
    /** The X-Robots-Tag header of the final answer. */
    xRobotsTag: string | null;
    body: string | null;
}
/**
 * Fetch a URL, following redirects manually so the hop count is observable
 * (the fetch spec's automatic redirect following discards it). Stops and
 * reports an error after MAX_REDIRECT_HOPS rather than looping forever on a
 * redirect cycle.
 */
export declare function fetchPage(url: string, opts: {
    userAgent: string;
    timeoutMs: number;
}): Promise<RawFetchResult>;

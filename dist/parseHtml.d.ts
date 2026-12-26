export interface ParsedHtml {
    title: string | null;
    metaDescription: string | null;
    h1Count: number;
    canonical: string | null;
    robotsMeta: string | null;
    googlebotMeta: string | null;
    /** Absolute URLs, deduped, resolved against the page's <base href>, or its own address. */
    links: string[];
}
/** Parse a page's HTML for the fields the CLI's checks need. Malformed HTML is tolerated (cheerio, like a browser, does best-effort parsing). */
export declare function parseHtml(html: string, pageUrl: string): ParsedHtml;

/** `none` is Google's short form of `noindex, nofollow`. */
function saysNoindex(directives) {
    // "max-image-preview: none" is about pictures, not about the page.
    const own = (directives ?? '').toLowerCase().replace(/max-[a-z-]+\s*:\s*[^\s,]+/g, '');
    return own.split(/[\s,]+/).some((word) => word === 'noindex' || word === 'none');
}
/** Directives that take a value after a colon, so the word before it is no crawler's name. */
const VALUED = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/i;
/**
 * The X-Robots-Tag header's noindex, for Google or for everyone. A rule can
 * name a crawler ("otherbot: noindex, nofollow"), and that name holds until the
 * next one, because several headers arrive joined with commas.
 */
export function headerSaysNoindex(header) {
    let forGoogle = true;
    for (const part of (header ?? '').split(',')) {
        const named = /^\s*([\w-]+)\s*:\s*(.*)$/s.exec(part);
        const isCrawler = named !== null && !VALUED.test(named[1]);
        if (isCrawler)
            forGoogle = /^googlebot$/i.test(named[1]);
        if (forGoogle && saysNoindex(isCrawler ? named[2] : part))
            return true;
    }
    return false;
}
export function metaSaysNoindex(page) {
    return saysNoindex(page.robotsMeta) || saysNoindex(page.googlebotMeta);
}
/** Kept out of Google by a meta tag or the response header. */
export function isNoindex(page) {
    return metaSaysNoindex(page) || headerSaysNoindex(page.xRobotsTag);
}
const answered = (page) => page.statusCode !== null && page.statusCode >= 200 && page.statusCode < 300;
/**
 * True when every HTML page that answered sends the noindex header. Vercel and
 * Netlify do that to preview addresses, where it is right: a CI job on a preview
 * must not fail for it. On a live site it hides everything, so the CLI says so.
 */
export function noindexHeaderEverywhere(pages) {
    const html = pages.filter((page) => answered(page) && page.h1Count !== null);
    return html.length > 0 && html.every((page) => headerSaysNoindex(page.xRobotsTag));
}

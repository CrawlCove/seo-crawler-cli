# Changelog

## 1.2.11, 2027-01-01

- A link the site writes to itself with `http://`, or with or without `www`, is followed at the site's own
  address. It used to be taken for another site's, so the page was never read and a broken one never
  reported. A site that moved to https often kept `http://` in its menu.

## 1.2.10, 2026-12-28

- A start address that redirects to a sign-in page of the same site, or to a locked shop's `/password`,
  is now named: on the terminal, and in the JSON as `redirectedToSignIn`. The crawl used to report one
  page with nothing wrong, although it never saw the site. The exit code is unchanged.

## 1.2.9, 2026-12-28

- No language is asked for. Node adds `accept-language: *` to every request, and some sites cannot read
  it: rhs.org.uk answered 404 on every page, so a crawl of 25 pages reported 600 broken links.
- A page that gives no answer is asked once more, on its own, before links to it count as broken
  (up to 20 pages a crawl).
- A page that answers 401, 403, 418 or 429 turned the crawler away, so it is no longer counted as a
  broken link. The JSON lists such pages in a new field, `refused`, and the CLI says how many there were.
- When the start address itself refuses the crawler, the CLI says nothing was checked and exits 1, whichever
  checks are in `--fail-on` (except `none`). It used to say "broken links: 1".
- robots.txt: a `Crawl-delay` or `Sitemap` line between two `User-agent` lines no longer ends the
  group (RFC 9309, 2.2.4). A rule for both crawlers reached only the second one.

## 1.2.8, 2026-12-26

- A noindex is found wherever Google reads it: in a second `robots` meta tag, in
  a `googlebot` meta tag, in the `X-Robots-Tag` response header, and written as
  `none`. Only the first `robots` tag was read before, so a page hidden by a
  plugin's second tag passed.
- When every page sends the noindex header, as Vercel and Netlify do on preview
  addresses, the CLI says so and does not count it. A CI job on a preview still
  passes.
- The JSON has new fields: `googlebotMeta` and `xRobotsTag` for each page, and
  `noindexHeaderEverywhere` for the crawl. The CSV has two new columns at the end.

## 1.2.7, 2026-12-26

- A start address that redirects to the same site under another spelling is
  crawled there: `crawlcove example.com` for a site that lives at
  `https://www.example.com`. It used to check one page, report no problems and
  exit 0, so a CI job could pass without the site being crawled. The new address
  has its own robots.txt, which is read too.
- A start address that redirects to another site, such as a login service, is
  still not followed. The CLI now says so.
- The JSON has two new fields: `siteOrigin`, the origin that was crawled, and
  `redirectedOffSite`.

## 1.2.6, 2026-12-25

- `crawlcove example.com` works. It ended in a Node stack trace, because only
  an address with `https://` was read. `localhost:3000` is read as
  `http://localhost:3000`; it used to answer that robots.txt disallows it.
- Something that is not an address says so in one line and exits with code 2.
- A site that cannot be reached is reported as that, with the reason (such as
  `ECONNREFUSED`), and so is a robots.txt that answers a server error. Both used
  to be reported as "robots.txt disallows".

## 1.2.5, 2026-12-25

- CSV output also guards a cell whose formula sits behind a space, or uses
  full-width signs, so a crawled title cannot run when the file is opened in a
  spreadsheet. Same rule as the Crawl Cove desktop app.

## 1.2.4, 2026-12-25

- Relative links start from the page's `<base href>` when it has one. The crawl
  used to work them out from the page's own address, so on a site with a base
  tag good links on inner pages were reported as broken.

## 1.2.3, 2026-12-24

- A link to a PDF, image or other file no longer ends the whole crawl with
  `ERR_ASSERTION`. It happened when the host closes the connection after each
  response.
- `--timeout` covers all of robots.txt. A server that sent its headers and then
  stalled used to hang the crawl; it is now treated like any robots.txt that
  cannot be read, and nothing is crawled.
- Missing titles counts HTML pages only. Every linked PDF, image and feed used
  to add one, so a site with no missing titles could still exit 1. If you set
  `--threshold` to allow for that, you can lower it.

## 1.2.2, 2026-12-23

- Pages in an older encoding (Shift_JIS, KOI8-R, ISO-8859-1, windows-1252 and
  the rest) are read in that encoding. Their titles and descriptions came out
  with broken characters before, because every page was read as UTF-8.
- `--timeout` now covers the whole page. A server that sent its headers and then
  stalled used to hang the crawl; it is now reported as `TIMEOUT`.

## 1.2.1, 2026-11-20

- The npm description and `crawlcove --help` read in plain sentences, and the
  README carries the test-site wording from main. No change to crawling,
  checks, output or exit codes.

## 1.2.0, 2026-11-20

- The summary counts each dead link once. A link from a crawled page to a URL
  that failed counts on the linking page; the failed page itself only adds one
  when no crawled page links to it (the seed, or a URL known only from a
  sitemap). Before, one dead link read as "broken links: 2".
- Missing titles and noindex count only pages that answered 2xx, so a 404
  template's missing title or `noindex` no longer adds to either count.
- Found by crawling [seo-test-site](https://github.com/CrawlCove/seo-test-site),
  whose two planted dead links read as four. If you pass `--threshold` above 1,
  the same site now reaches it with fewer issues.

## 1.1.4, 2026-10-25

- `--output csv` in a terminal saves to your Downloads folder as
  `crawlcove-<host>-<date>-<time>.csv` (never overwriting, falling back to the
  current directory if there is no Downloads folder) and prints the path. Piped
  or redirected CSV still goes to stdout, so `> out.csv` and CI are unchanged;
  `--file -` forces stdout. JSON output is unchanged.

## 1.1.2, 2026-09-29

- `crawlcove --version`.
- README: install globally from the release tarball URL; on npm 10 a global
  `github:` install silently leaves a dangling symlink into npm's cache.

## 1.1.1, 2026-09-29

- The built `dist/` is now committed, so `npm install -g github:CrawlCove/seo-crawler-cli`
  and `npx github:CrawlCove/seo-crawler-cli` work on every npm version. (npm 10's
  global git install skips dev dependencies before running `prepare`, so the
  previous build-on-install approach failed with `tsc: not found` on Node 20.)
  CI now fails if `dist/` is stale.

## 1.1.0, 2026-09-29

- The JSON result now carries `summary` (`brokenLinks`, `missingTitles`,
  `noindex`, `redirectChains`). The exit code is decided on these counts, so
  consumers such as `crawlcove-action` no longer re-derive them.
- Library: `summarizeChecks()` accepts anything with a `pages` array;
  `CheckSummary` is exported from the package root.

## 1.0.0, 2026-09-29

Initial release.

- `crawlcove crawl <url>` (breadth-first, same-origin, `--max-pages`,
  `--concurrency`, `--timeout`); `crawl` is the default command so
  `crawlcove <url>` works too.
- Respects robots.txt (`User-agent: crawlcove-cli` group, else `*`): disallowed
  URLs are never fetched and are listed under `robotsBlocked`; a disallowed
  start URL exits 2 without fetching anything. `--ignore-robots` opts out for
  sites you own.
- Checks: status codes, redirect chains (2+ hops), titles, meta descriptions,
  H1 counts, canonicals, noindex (robots meta), broken internal links.
- `--output json|csv`, `--file <path>`.
- `--fail-on <checks>` and `--threshold <n>` for a configurable non-zero exit
  code, built for CI (see the upcoming `crawlcove-action`, which wraps this
  CLI).
- Output field names match [crawlcove-export-spec](https://github.com/CrawlCove/seo-crawl-export-spec)
  where the CLI checks the same thing, so a consumer of the desktop app's
  export needs no translation layer to also consume this CLI's output.

Known gaps for a later release: X-Robots-Tag response headers are not read
(only the `<meta name="robots">` tag) and `Crawl-delay` is ignored. The
README's Limitations section has the detail.

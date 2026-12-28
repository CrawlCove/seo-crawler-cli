#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { Command } from 'commander'
import { NotAnAddressError, startUrl } from './address.js'
import { crawlSite, DEFAULT_CRAWL_OPTIONS, SeedBlockedByRobotsError } from './crawl.js'
import { shouldFail } from './checks.js'
import { toCsv, toJson } from './output.js'
import { defaultDestination } from './download.js'
import { ALL_FAIL_ON_CHECKS, type FailOnCheck } from './types.js'

const program = new Command()

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string
}

program
  .name('crawlcove')
  .description('Crawl a site from a script or CI, check every page, and exit non-zero when the checks fail.')
  .version(version)

program
  .command('crawl', { isDefault: true })
  .description('Crawl a site from <url> and report every page (default command: `crawlcove <url>` works too)')
  .argument('<url>', 'URL to start crawling from, such as https://example.com, example.com or localhost:3000')
  .option('-o, --output <format>', 'json or csv', 'json')
  .option(
    '--file <path>',
    'write output to this path. Default: JSON to stdout; CSV to your Downloads folder when run in a terminal, ' +
      'to stdout when piped or redirected. "-" forces stdout.'
  )
  .option('--max-pages <n>', 'stop after crawling this many pages', '100')
  .option('--concurrency <n>', 'simultaneous requests', '4')
  .option('--timeout <ms>', 'per-request timeout in milliseconds', '15000')
  .option(
    '--ignore-robots',
    'crawl URLs that robots.txt disallows (only for sites you own or are authorised to crawl)',
    false
  )
  .option(
    '--fail-on <checks>',
    `comma-separated: ${ALL_FAIL_ON_CHECKS.join(', ')}, or "none"`,
    ALL_FAIL_ON_CHECKS.join(',')
  )
  .option('--threshold <n>', 'exit non-zero once the selected checks total this many issues', '1')
  .action(async (typed: string, opts) => {
    let url: string
    try {
      url = startUrl(typed)
    } catch (err) {
      if (!(err instanceof NotAnAddressError)) throw err
      console.error(`crawlcove: ${err.message}`)
      process.exitCode = 2
      return
    }

    const failOn: FailOnCheck[] =
      opts.failOn === 'none'
        ? []
        : (opts.failOn.split(',').map((s: string) => s.trim()) as FailOnCheck[])
    for (const check of failOn) {
      if (!ALL_FAIL_ON_CHECKS.includes(check)) {
        console.error(`Unknown --fail-on check "${check}". Valid: ${ALL_FAIL_ON_CHECKS.join(', ')}`)
        process.exitCode = 2
        return
      }
    }

    let result
    try {
      result = await crawlSite(url, {
        ...DEFAULT_CRAWL_OPTIONS,
        maxPages: Number(opts.maxPages),
        concurrency: Number(opts.concurrency),
        timeoutMs: Number(opts.timeout),
        ignoreRobots: Boolean(opts.ignoreRobots)
      })
    } catch (err) {
      if (err instanceof SeedBlockedByRobotsError) {
        console.error(
          `crawlcove: ${err.message}. Nothing was fetched. ` +
            (err.unreachable ? 'Check the address, and that the site is up.' : 'If you own this site, re-run with --ignore-robots.')
        )
        process.exitCode = 2
        return
      }
      throw err
    }

    const format: 'csv' | 'json' = opts.output === 'csv' ? 'csv' : 'json'
    const text = format === 'csv' ? toCsv(result) : toJson(result)
    const dest =
      opts.file && opts.file !== '-'
        ? { kind: 'file' as const, path: String(opts.file) }
        : opts.file === '-'
          ? { kind: 'stdout' as const }
          : defaultDestination(format, url, Boolean(process.stdout.isTTY))
    if (dest.kind === 'file') {
      writeFileSync(dest.path, text, 'utf8')
      if (!opts.file) console.error(`crawlcove: ${format.toUpperCase()} saved to ${dest.path}`)
    } else {
      process.stdout.write(text)
    }

    if (result.redirectedOffSite) {
      console.error(
        `\ncrawlcove: ${url} redirects to another site, ${result.redirectedOffSite}, so only that one page was checked. ` +
          'To crawl that site, start from its address.'
      )
    } else if (result.siteOrigin !== new URL(url).origin) {
      console.error(`\ncrawlcove: ${url} redirects to ${result.siteOrigin}, so that is the site crawled.`)
    }

    if (result.redirectedToSignIn) {
      console.error(
        `\ncrawlcove: ${url} sent the crawler to a sign-in page, ${result.redirectedToSignIn.split(/[?#]/)[0]}, so the pages behind it were not checked. ` +
          'Start from an address that opens without signing in.'
      )
    }

    if (result.noindexHeaderEverywhere) {
      console.error(
        '\ncrawlcove: every page sends the header X-Robots-Tag: noindex, so none of them can appear in Google. ' +
          'That is normal on a preview address and is not counted below. On a live site, remove it.'
      )
    }

    // The start address is always the first page. Refused there, nothing was checked, and a CI job must not pass on that.
    const startRefused = result.refused.includes(url)
    if (startRefused) {
      console.error(
        `\ncrawlcove: ${url} refused the crawler (HTTP ${result.pages[0].statusCode}), so nothing was checked. ` +
          'Firewalls often do this to automated tools. If it is your site, let this computer or the user agent "crawlcove-cli" through and run it again.'
      )
    }

    const summary = result.summary
    const refusedNote = !startRefused && result.refused.length > 0 ? ` ${result.refused.length} page(s) refused the crawler (401, 403, 418 or 429) and were not checked.` : ''
    const robotsNote = result.robotsIgnored
      ? ' robots.txt ignored (--ignore-robots).'
      : result.robotsBlocked.length > 0
        ? ` ${result.robotsBlocked.length} URL(s) skipped because robots.txt disallows them.`
        : ''
    console.error(
      `\ncrawlcove: ${result.pageCount} page(s) crawled${result.truncated ? ' (truncated at --max-pages)' : ''}. ` +
        `broken links: ${summary.brokenLinks}, missing titles: ${summary.missingTitles}, ` +
        `noindex: ${summary.noindex}, redirect chains: ${summary.redirectChains}.${robotsNote}${refusedNote}`
    )

    if (shouldFail(summary, failOn, Number(opts.threshold)) || (startRefused && failOn.length > 0)) {
      process.exitCode = 1
    }
  })

program.parseAsync(process.argv)

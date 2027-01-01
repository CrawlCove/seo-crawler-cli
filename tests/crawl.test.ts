import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { crawlSite, DEFAULT_CRAWL_OPTIONS, isSameSite, onThisSite, isSignInPage, SeedBlockedByRobotsError } from '../src/crawl.js'
import { FixtureServer } from './fixtureServer.js'

const NOW = () => new Date('2026-09-24T09:00:00.000Z')

describe('crawlSite', () => {
  let server: FixtureServer | { close(): Promise<void> }

  afterEach(async () => {
    await server.close()
  })

  /** A server that reads the request, for what fixed routes cannot show. */
  async function listen(handler: RequestListener): Promise<string> {
    const http = createServer(handler)
    server = {
      close: () =>
        new Promise<void>((resolve) => {
          http.close(() => resolve())
          http.closeAllConnections()
        })
    }
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    return `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  }

  it('follows same-origin links breadth-first and stops discovering new ones past max-pages', async () => {
    server = new FixtureServer({
      '/': { body: '<html><head><title>Home</title></head><body><a href="/about">About</a></body></html>' },
      '/about': {
        body: '<html><head><title>About</title></head><body><a href="/contact">Contact</a></body></html>'
      },
      '/contact': { body: '<html><head><title>Contact</title></head><body></body></html>' }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, maxPages: 100, now: NOW })
    expect(result.pageCount).toBe(3)
    expect(result.truncated).toBe(false)
    expect(result.pages.map((p) => p.url).sort()).toEqual(
      [base + '/', base + '/about', base + '/contact'].sort()
    )
  })

  it('never follows a link to another origin', async () => {
    server = new FixtureServer({
      '/': {
        body: '<html><body><a href="https://elsewhere.test/page">Away</a></body></html>'
      }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(result.pageCount).toBe(1)
    expect(result.pages[0].url).toBe(base + '/')
  })

  it('asks for no language, so a site that cannot read "*" answers', async () => {
    const seen: string[] = []
    const base = await listen((req, res) => {
      seen.push(`${req.url} ${JSON.stringify(req.headers['accept-language'] ?? '')}`)
      res.writeHead(req.headers['accept-language'] === '*' ? 404 : 200, { 'content-type': 'text/html' })
      res.end(req.url === '/robots.txt' ? '' : '<html><head><title>T</title></head><body><a href="/about">About</a></body></html>')
    })
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(seen).toEqual(['/robots.txt ""', '/ ""', '/about ""'])
    expect(result.summary.brokenLinks).toBe(0)
  })

  it('asks a page that gave no answer once more before calling a link to it broken', async () => {
    const asked = new Map<string, number>()
    const base = await listen((req, res) => {
      const n = (asked.get(req.url!) ?? 0) + 1
      asked.set(req.url!, n)
      if (req.url === '/dead' || (req.url === '/slow' && n === 1)) return void req.socket.destroy()
      res.writeHead(req.url === '/robots.txt' ? 404 : 200, { 'content-type': 'text/html' })
      res.end('<html><head><title>T</title></head><body><a href="/slow">s</a><a href="/dead">d</a></body></html>')
    })
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(result.pages.find((p) => p.url === base + '/slow')?.statusCode).toBe(200)
    expect(result.pages.find((p) => p.url === base + '/dead')?.fetchError).not.toBeNull()
    expect(result.pages[0].brokenInternalLinks).toEqual([base + '/dead'])
  })

  it('caps the crawl at maxPages and reports truncated', async () => {
    server = new FixtureServer({
      '/': { body: '<html><body><a href="/p1">1</a><a href="/p2">2</a><a href="/p3">3</a></body></html>' },
      '/p1': { body: '<html><body></body></html>' },
      '/p2': { body: '<html><body></body></html>' },
      '/p3': { body: '<html><body></body></html>' }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, maxPages: 2, now: NOW })
    expect(result.pageCount).toBe(2)
    expect(result.truncated).toBe(true)
  })

  it('counts a noindex from a second robots tag, a googlebot tag or the response header', async () => {
    const page = (head: string) => `<html><head><title>T</title>${head}</head><body></body></html>`
    server = new FixtureServer({
      '/': { body: page('').replace('<body>', '<body><a href="/second">a</a><a href="/googlebot">b</a><a href="/header">c</a><a href="/file.pdf">d</a><a href="/other">e</a>') },
      '/second': { body: page('<meta name="robots" content="index, follow"><meta name="robots" content="noindex">') },
      '/googlebot': { body: page('<meta name="googlebot" content="none">') },
      '/header': { body: page(''), headers: { 'x-robots-tag': 'noindex' } },
      '/other': { body: page('<meta name="robots" content="max-image-preview: none">'), headers: { 'x-robots-tag': 'otherbot: noindex, nofollow' } },
      '/file.pdf': { body: '%PDF', headers: { 'content-type': 'application/pdf', 'x-robots-tag': 'noindex' } }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    const at = (path: string) => result.pages.find((p) => p.url === base + path)!
    expect(result.summary.noindex).toBe(3)
    expect(result.noindexHeaderEverywhere).toBe(false)
    expect(['/', '/second', '/googlebot', '/header', '/other'].map((path) => at(path).indexable)).toEqual([true, false, false, false, true])
    expect(at('/second').robotsMeta).toBe('index, follow, noindex')
    expect(at('/googlebot').googlebotMeta).toBe('none')
    expect(at('/header').xRobotsTag).toBe('noindex')
  })

  it('does not fail a preview address whose host sends the noindex header on every page', async () => {
    const headers = { 'x-robots-tag': 'noindex' }
    server = new FixtureServer({
      '/': { body: '<html><head><title>T</title></head><body><a href="/a">a</a></body></html>', headers },
      '/a': { body: '<html><head><title>A</title><meta name="robots" content="noindex"></head><body></body></html>', headers }
    })
    const result = await crawlSite((await server.listen()) + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(result.noindexHeaderEverywhere).toBe(true)
    // The page's own tag still counts: the host did not write that one.
    expect(result.summary.noindex).toBe(1)
  })

  it('marks a page as noindex-aware indexable=false, and flags links pointing at broken pages', async () => {
    server = new FixtureServer({
      '/': {
        body: '<html><body><a href="/broken">Broken</a><a href="/noindexed">Noindexed</a></body></html>'
      },
      '/noindexed': { body: '<html><head><meta name="robots" content="noindex"></head><body></body></html>' }
      // '/broken' deliberately not registered -> 404
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    const home = result.pages.find((p) => p.url === base + '/')!
    const broken = result.pages.find((p) => p.url === base + '/broken')!
    const noindexed = result.pages.find((p) => p.url === base + '/noindexed')!

    expect(home.brokenInternalLinks).toEqual([base + '/broken'])
    expect(result.summary).toEqual({ brokenLinks: 1, missingTitles: 2, noindex: 1, redirectChains: 0 })
    expect(broken.statusCode).toBe(404)
    expect(broken.indexable).toBe(false)
    expect(noindexed.robotsMeta).toBe('noindex')
    expect(noindexed.indexable).toBe(false)
  })

  it('records redirect hops on a page reached via a redirect', async () => {
    server = new FixtureServer({
      '/': { body: '<html><body><a href="/old">Old</a></body></html>' },
      '/old': { status: 301, headers: { location: '/new' } },
      '/new': { body: '<html><head><title>New</title></head><body></body></html>' }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    const old = result.pages.find((p) => p.url === base + '/old')!
    expect(old.redirectHops).toBe(1)
    expect(old.finalUrl).toBe(base + '/new')
  })

  it('never fetches a URL robots.txt disallows, and lists it in robotsBlocked', async () => {
    let fetchedPrivate = false
    server = new FixtureServer({
      '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /private\n' },
      '/': { body: '<html><body><a href="/private">P</a><a href="/public">Q</a></body></html>' },
      '/public': { body: '<html><head><title>Public</title></head><body></body></html>' },
      '/private': { body: '<html><head><title>Private</title></head><body></body></html>' }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    fetchedPrivate = result.pages.some((p) => p.url === base + '/private')
    expect(fetchedPrivate).toBe(false)
    expect(result.pages.map((p) => p.url).sort()).toEqual([base + '/', base + '/public'].sort())
    expect(result.robotsBlocked).toEqual([base + '/private'])
    expect(result.robotsIgnored).toBe(false)
  })

  it('crawls disallowed URLs when ignoreRobots is set, and says so', async () => {
    server = new FixtureServer({
      '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /\n' },
      '/': { body: '<html><body><a href="/private">P</a></body></html>' },
      '/private': { body: '<html><head><title>Private</title></head><body></body></html>' }
    })
    const base = await server.listen()
    const result = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, ignoreRobots: true, now: NOW })
    expect(result.pageCount).toBe(2)
    expect(result.robotsIgnored).toBe(true)
    expect(result.robotsBlocked).toEqual([])
  })

  it('lists pages that refuse the crawler apart from broken links', async () => {
    server = new FixtureServer({
      '/': { body: '<title>Home</title><h1>Home</h1><a href="/members">Members</a><a href="/gone">Gone</a>' },
      '/members': { status: 401 }
    })
    const base = await server.listen()

    const result = await crawlSite(`${base}/`, DEFAULT_CRAWL_OPTIONS)

    expect(result.refused).toEqual([`${base}/members`])
    expect(result.pages[0].brokenInternalLinks).toEqual([`${base}/gone`])
    expect(result.summary.brokenLinks).toBe(1)
  })

  it('throws SeedBlockedByRobotsError instead of crawling when the seed itself is disallowed', async () => {
    server = new FixtureServer({
      '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /\n' },
      '/': { body: '<html><body></body></html>' }
    })
    const base = await server.listen()
    await expect(crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })).rejects.toBeInstanceOf(
      SeedBlockedByRobotsError
    )
  })

  it('says when the site never answered or its robots.txt is failing, not that robots.txt disallows it', async () => {
    server = new FixtureServer({ '/robots.txt': { status: 503, body: '' }, '/': { body: '<html></html>' } })
    const base = await server.listen()
    await expect(crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })).rejects.toMatchObject({
      message: `${base}/robots.txt answered HTTP 503, which crawlers read as "stay away"`,
      unreachable: false
    })
    await server.close()
    server = new FixtureServer({})
    await server.listen() // something for afterEach to close; the first address now refuses
    await expect(crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })).rejects.toMatchObject({
      message: `could not reach ${base} (ECONNREFUSED)`,
      unreachable: true
    })
  })

  it('crawls the site its start address redirects to, reading that robots.txt', async () => {
    server = new FixtureServer({
      '/': { body: '<html><head><title>Home</title></head><body><a href="/">Home</a><a href="/about">About</a><a href="/private">Private</a></body></html>' },
      '/about': { body: '<html><head><title>About</title></head><body><a href="/gone">Gone</a></body></html>' },
      '/robots.txt': { headers: { 'content-type': 'text/plain' }, body: 'User-agent: *\nDisallow: /private' }
    })
    const base = await server.listen()
    const typed = new FixtureServer({ '/': { status: 301, headers: { location: base + '/' } } })
    const start = await typed.listen()
    try {
      const result = await crawlSite(start + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
      expect(result.siteOrigin).toBe(base)
      expect(result.redirectedOffSite).toBeNull()
      expect(result.pages.map((p) => p.url)).toEqual([start + '/', base + '/about', base + '/gone'])
      expect(result.robotsBlocked).toEqual([base + '/private'])
      expect(result.summary.brokenLinks).toBe(1)
    } finally {
      await typed.close()
    }
  })

  it('does not crawl another site its start address redirects to, and says where it went', async () => {
    server = new FixtureServer({
      '/login': { body: '<html><head><title>Sign in</title></head><body><a href="/help">Help</a></body></html>' }
    })
    const elsewhere = (await server.listen()).replace('127.0.0.1', 'localhost')
    const typed = new FixtureServer({ '/': { status: 302, headers: { location: elsewhere + '/login' } } })
    const start = await typed.listen()
    try {
      const result = await crawlSite(start + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
      expect(result.pageCount).toBe(1)
      expect(result.redirectedOffSite).toBe(elsewhere + '/login')
      expect(result.redirectedToSignIn).toBeNull()
      expect(result.siteOrigin).toBe(start)
    } finally {
      await typed.close()
    }
  })

  it('says when its start address redirects to a sign-in page of the same site', async () => {
    server = new FixtureServer({
      '/': { status: 302, headers: { location: '/password' } },
      '/password': { body: '<html><head><title>Opening soon</title></head><body><p>Locked</p></body></html>' }
    })
    const base = await server.listen()
    const locked = await crawlSite(base + '/', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(locked.redirectedToSignIn).toBe(base + '/password')
    // Asked for by name, it is the page to check.
    const asked = await crawlSite(base + '/password', { ...DEFAULT_CRAWL_OPTIONS, now: NOW })
    expect(asked.redirectedToSignIn).toBeNull()
  })
})

describe('isSameSite', () => {
  it('knows the same site under another spelling', () => {
    expect(isSameSite('http://example.com/', 'https://www.example.com/en/')).toBe(true)
    expect(isSameSite('https://example.com/', 'https://shop.example.com/')).toBe(false)
    expect(isSameSite('https://example.com/', 'https://login.example.org/')).toBe(false)
  })
})

describe('isSignInPage', () => {
  it('knows a sign-in address from one that only mentions it', () => {
    for (const path of ['/login', '/wp-login.php', '/accounts/login/', '/en/sign-in', '/password']) expect(isSignInPage('https://a.test' + path), path).toBe(true)
    for (const path of ['/', '/authors/jane', '/blog/how-to-login-faster', '/products/password-book']) expect(isSignInPage('https://a.test' + path), path).toBe(false)
  })
})

describe('onThisSite', () => {
  it.each([
    ['https://www.e.com/a?b=1', 'https://www.e.com/a?b=1'],
    ['http://www.e.com/a?b=1', 'https://www.e.com/a?b=1'],
    ['http://e.com/a', 'https://www.e.com/a'],
    ['https://e.com/a', 'https://www.e.com/a'],
    ['https://blog.e.com/a', null],
    ['http://other.com/', null],
    ['http://www.e.com:8080/a', null],
    ['mailto:a@e.com', null]
  ])('%s', (link, read) => expect(onThisSite(link, 'https://www.e.com')).toBe(read))

  it('does not turn https into http', () => {
    expect(onThisSite('https://e.com/a', 'http://e.com')).toBeNull()
  })
})

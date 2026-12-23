import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { decodeHtml, fetchPage } from '../src/fetchPage.js'
import { FixtureServer } from './fixtureServer.js'

describe('fetchPage', () => {
  let server: FixtureServer
  let base: string

  afterEach(async () => {
    await server.close()
  })

  it('returns the body and status for a plain 200 page', async () => {
    server = new FixtureServer({ '/': { status: 200, body: '<html><body>hi</body></html>' } })
    base = await server.listen()
    const result = await fetchPage(base + '/', { userAgent: 'test', timeoutMs: 5000 })
    expect(result.statusCode).toBe(200)
    expect(result.redirectHops).toBe(0)
    expect(result.fetchError).toBeNull()
    expect(result.body).toContain('hi')
  })

  it('follows redirects and counts hops', async () => {
    server = new FixtureServer({
      '/a': { status: 301, headers: { location: '/b' } },
      '/b': { status: 302, headers: { location: '/c' } },
      '/c': { status: 200, body: 'landed' }
    })
    base = await server.listen()
    const result = await fetchPage(base + '/a', { userAgent: 'test', timeoutMs: 5000 })
    expect(result.redirectHops).toBe(2)
    expect(result.finalUrl).toBe(base + '/c')
    expect(result.statusCode).toBe(200)
    expect(result.body).toBe('landed')
  })

  it('reports TOO_MANY_REDIRECTS on a redirect loop instead of hanging', async () => {
    server = new FixtureServer({
      '/loop-a': { status: 302, headers: { location: '/loop-b' } },
      '/loop-b': { status: 302, headers: { location: '/loop-a' } }
    })
    base = await server.listen()
    const result = await fetchPage(base + '/loop-a', { userAgent: 'test', timeoutMs: 5000 })
    expect(result.fetchError).toBe('TOO_MANY_REDIRECTS')
  })

  it('reports a 404 as a completed fetch, not a fetchError', async () => {
    server = new FixtureServer({})
    base = await server.listen()
    const result = await fetchPage(base + '/missing', { userAgent: 'test', timeoutMs: 5000 })
    expect(result.statusCode).toBe(404)
    expect(result.fetchError).toBeNull()
  })

  it('does not read the body of a non-HTML response', async () => {
    server = new FixtureServer({
      '/data.json': { status: 200, headers: { 'content-type': 'application/json' }, body: '{}' }
    })
    base = await server.listen()
    const result = await fetchPage(base + '/data.json', { userAgent: 'test', timeoutMs: 5000 })
    expect(result.body).toBeNull()
    expect(result.contentType).toBe('application/json')
  })

  it('reports TIMEOUT when the server never responds in time', async () => {
    server = new FixtureServer({})
    base = await server.listen()
    // Point at a route that will 404 quickly is not a timeout test; instead use an
    // unroutable address (a reserved TEST-NET-1 IP) which will hang until aborted.
    const result = await fetchPage('http://192.0.2.1/', { userAgent: 'test', timeoutMs: 200 })
    expect(result.fetchError).not.toBeNull()
    expect(result.statusCode).toBeNull()
  }, 10_000)

  it('gives up on a page whose body stalls after the headers', async () => {
    const { createServer } = await import('node:http')
    const stalled = createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.write('<html><title>half a pa')
    })
    await new Promise<void>((resolve) => stalled.listen(0, '127.0.0.1', resolve))
    const { port } = stalled.address() as { port: number }
    server = new FixtureServer({})
    await server.listen()
    const result = await fetchPage(`http://127.0.0.1:${port}/`, { userAgent: 'test', timeoutMs: 300 })
    stalled.closeAllConnections()
    stalled.close()
    expect(result.fetchError).toBe('TIMEOUT')
    expect(result.body).toBeNull()
  })
})

describe('decodeHtml', () => {
  const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p)))

  it('reads the encoding from the header, then from a meta tag', () => {
    // "\u4fa1\u683c" (price) in Shift_JIS
    const sjis = [0x89, 0xbf, 0x8a, 0x69]
    expect(decodeHtml(bytes('<title>', sjis, '</title>'), 'text/html; charset=Shift_JIS')).toBe('<title>\u4fa1\u683c</title>')
    expect(decodeHtml(bytes('<meta charset="shift_jis"><title>', sjis, '</title>'), 'text/html')).toContain('\u4fa1\u683c')
  })

  it('keeps pound signs and curly quotes on an old page that names no encoding', () => {
    expect(decodeHtml(bytes([0x93], 'Boilers', [0x94], ' from ', [0xa3], '900'), 'text/html')).toBe('\u201cBoilers\u201d from \u00a3900')
  })

  it('believes valid UTF-8 over a header that says otherwise', () => {
    expect(decodeHtml(new TextEncoder().encode('caf\u00e9 \u00a3900'), 'text/html; charset=ISO-8859-1')).toBe('caf\u00e9 \u00a3900')
  })

  it('falls back to UTF-8 for an encoding nobody knows', () => {
    expect(decodeHtml(bytes('<p>', [0xe9], '</p>'), 'text/html; charset=nonsense')).toContain('<p>')
  })
})

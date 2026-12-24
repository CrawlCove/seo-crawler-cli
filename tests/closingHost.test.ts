import { spawn, type ChildProcess } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { crawlSite, DEFAULT_CRAWL_OPTIONS } from '../src/crawl.js'

// A raw socket server in its own process: every response says "Connection: close"
// and hangs up straight after the last byte. In-process servers never showed the crash.
const HOST = `
const net = require('node:net')
const links = Array.from({ length: 12 }, (_, i) => '<a href="/f' + i + '.pdf">f</a><a href="/p' + i + '">p</a>').join('')
net.createServer((socket) => {
  socket.on('error', () => {})
  socket.once('data', (data) => {
    const path = data.toString().split(' ')[1]
    const file = path.startsWith('/f')
    const body = path === '/robots.txt' || file ? 'x'.repeat(103194) : '<title>t</title><h1>x</h1>' + links
    socket.write('HTTP/1.1 ' + (path === '/robots.txt' ? '404 Not Found' : '200 OK') +
      '\\r\\nConnection: close\\r\\nContent-Type: ' + (file ? 'application/pdf' : 'text/html') +
      '\\r\\nContent-Length: ' + body.length + '\\r\\n\\r\\n')
    socket.write(body)
    socket.end()
  })
}).listen(0, '127.0.0.1', function () { console.log(this.address().port) })
`

let host: ChildProcess | undefined
afterEach(() => host?.kill())

describe('a host that closes the connection after each response', () => {
  it('is crawled to the end when its pages link to files', async () => {
    host = spawn(process.execPath, ['-e', HOST], { stdio: ['ignore', 'pipe', 'inherit'] })
    const port = await new Promise<string>((resolve) => host?.stdout?.once('data', (d) => resolve(String(d).trim())))
    const result = await crawlSite(`http://127.0.0.1:${port}/`, DEFAULT_CRAWL_OPTIONS)
    expect(result.pageCount).toBe(25)
    expect(result.pages.every((page) => page.statusCode === 200)).toBe(true)
    // The twelve PDFs have no title to miss.
    expect(result.summary.missingTitles).toBe(0)
  })
})

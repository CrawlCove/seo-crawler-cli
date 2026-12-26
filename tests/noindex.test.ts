import { describe, expect, it } from 'vitest'
import { headerSaysNoindex } from '../src/noindex.js'

describe('headerSaysNoindex', () => {
  it.each([
    ['noindex', true], ['NOINDEX, nofollow', true], ['none', true], ['googlebot: noindex', true], ['otherbot: nofollow, googlebot: noindex', true],
    ['noindex, otherbot: nofollow', true], ['otherbot: noindex, nofollow', false], ['max-image-preview: none', false], ['max-snippet: 50, noindex', true],
    ['unavailable_after: 25 Jun 2027 15:00:00 PST', false], ['', false], [null, false]
  ])('%s', (header, want) => expect(headerSaysNoindex(header)).toBe(want))
})

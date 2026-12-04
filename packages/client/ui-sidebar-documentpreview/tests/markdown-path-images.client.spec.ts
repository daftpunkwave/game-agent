import { describe, expect, it } from 'vitest'
import { markdownImageDestination } from '../src/client/markdown/path-images.ts'

describe('Markdown preview image destinations', () => {
  it.each([
    ['images/a.png', 'images/a.png'],
    ['./images/a.png', './images/a.png'],
    ['../a.png', '../a.png'],
    ['../../secret.png', '../../secret.png'],
    ['/tmp/a.png', '/tmp/a.png'],
    ['images/中文%20图.png?size=2#detail', 'images/中文 图.png'],
    ['images/a%23b%3Fc%25.png', 'images/a#b?c%.png'],
    ['a.png?../../secret.png', 'a.png'],
    ['a.png#../../secret.png', 'a.png'],
    ['C:/images/a.png', 'C:/images/a.png'],
    ['C:\\images\\a.png', 'C:\\images\\a.png'],
  ])('keeps %s as a decoded path for a workspace-only byte read', (destination, path) => {
    expect(markdownImageDestination(destination)).toEqual({ path, mediaType: 'image/png' })
  })

  it.each([
    ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'],
    ['webp', 'image/webp'], ['bmp', 'image/bmp'], ['ico', 'image/x-icon'], ['svg', 'image/svg+xml'],
  ])('allows only the image MIME type for .%s, including uppercase suffixes', (suffix, mediaType) => {
    expect(markdownImageDestination(`images/a.${suffix}`)?.mediaType).toBe(mediaType)
    expect(markdownImageDestination(`images/a.${suffix.toUpperCase()}`)?.mediaType).toBe(mediaType)
  })

  it.each(['', '#figure', '?size=2', '//cdn.test/a.png', '\\\\server\\a.png', '/\\server/a.png',
    '%2F%2Fcdn.test/a.png', '%5C%5Cserver%5Ca.png', 'file:///tmp/a.png', 'FILE:///tmp/a.png',
    'javascript:alert(1)', 'data:image/png;base64,AAAA', 'blob:https://example.test/a.png',
    'https://example.test/a.png', 'http://example.test/a.png', 'https%3A%2F%2Fexample.test/a.png',
    'C:a.png', '%ZZ.png', 'a%00.png', 'a%0A.png', 'a\u007f.png', 'file%3A%2F%2F%2Ftmp/a.png',
    'a.html', 'a.htm', 'a.pdf', 'a.txt', 'a.js', 'a.png.html', 'a.png/', 'a.png%3F', 'a.png%23',
  ])('does not identify unsupported destination %j as a Host file', (destination) => {
    expect(markdownImageDestination(destination)).toBeUndefined()
  })

  it('does not resolve paths or create any transport URL in the browser', () => {
    expect(markdownImageDestination('../outside.png')).toEqual({ path: '../outside.png', mediaType: 'image/png' })
    expect(markdownImageDestination('images/a.png')).not.toHaveProperty('url')
  })
})

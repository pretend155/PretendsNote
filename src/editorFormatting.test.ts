import { describe, expect, it } from 'vitest'
import { insertMarkdownBlock, prefixMarkdownLines, wrapMarkdown } from './editorFormatting'

describe('editor markdown formatting', () => {
  it('wraps and unwraps selected text', () => {
    expect(wrapMarkdown('abc', { start: 0, end: 3 }, '*').value).toBe('*abc*')
    expect(wrapMarkdown('*abc*', { start: 0, end: 5 }, '*').value).toBe('abc')
    expect(wrapMarkdown('*abc*', { start: 1, end: 4 }, '*').value).toBe('abc')
  })
  it('prefixes all selected lines without losing the block', () => {
    expect(prefixMarkdownLines('a\nb', { start: 0, end: 3 }, '- ').value).toBe('- a\n- b')
  })
  it('separates inserted blocks from surrounding text', () => {
    expect(insertMarkdownBlock('ab', { start: 1, end: 1 }, '---').value).toBe('a\n---\nb')
  })
})

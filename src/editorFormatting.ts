export type EditorSelection = { start: number; end: number }

export function wrapMarkdown(content: string, selection: EditorSelection, before: string, after = before, placeholder = '文字') {
  const selected = content.slice(selection.start, selection.end)
  const surrounded = content.slice(Math.max(0, selection.start - before.length), selection.start) === before
    && content.slice(selection.end, selection.end + after.length) === after
  if (surrounded) {
    return {
      value: `${content.slice(0, selection.start - before.length)}${selected}${content.slice(selection.end + after.length)}`,
      selection: { start: selection.start - before.length, end: selection.end - before.length },
    }
  }
  const wrapped = `${before}${selected || placeholder}${after}`
  const alreadyWrapped = selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length
  const replacement = alreadyWrapped ? selected.slice(before.length, selected.length - after.length) : wrapped
  const value = `${content.slice(0, selection.start)}${replacement}${content.slice(selection.end)}`
  const innerStart = selection.start + (alreadyWrapped ? 0 : before.length)
  const innerEnd = innerStart + (alreadyWrapped ? replacement.length : (selected || placeholder).length)
  return { value, selection: { start: innerStart, end: innerEnd } }
}

export function prefixMarkdownLines(content: string, selection: EditorSelection, prefix: string) {
  const lineStart = content.lastIndexOf('\n', Math.max(0, selection.start - 1)) + 1
  const nextBreak = content.indexOf('\n', selection.end)
  const lineEnd = nextBreak < 0 ? content.length : nextBreak
  const block = content.slice(lineStart, lineEnd)
  const lines = block.split('\n')
  const remove = lines.every(line => !line || line.startsWith(prefix))
  const replacement = lines.map(line => remove && line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`).join('\n')
  return {
    value: `${content.slice(0, lineStart)}${replacement}${content.slice(lineEnd)}`,
    selection: { start: lineStart, end: lineStart + replacement.length },
  }
}

export function insertMarkdownBlock(content: string, selection: EditorSelection, block: string) {
  const spacerBefore = selection.start > 0 && content[selection.start - 1] !== '\n' ? '\n' : ''
  const spacerAfter = selection.end < content.length && content[selection.end] !== '\n' ? '\n' : ''
  const replacement = `${spacerBefore}${block}${spacerAfter}`
  return {
    value: `${content.slice(0, selection.start)}${replacement}${content.slice(selection.end)}`,
    selection: { start: selection.start + spacerBefore.length, end: selection.start + spacerBefore.length + block.length },
  }
}

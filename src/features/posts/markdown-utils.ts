export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'quote'
  | 'code'
  | 'table'

export interface TextEditResult {
  value: string
  selectionStart: number
  selectionEnd: number
}

function wrapInline(
  value: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
  placeholder: string,
): TextEditResult {
  const selected = value.slice(start, end)
  const content = selected || placeholder
  const next = value.slice(0, start) + prefix + content + suffix + value.slice(end)
  const caretStart = start + prefix.length
  return {
    value: next,
    selectionStart: caretStart,
    selectionEnd: caretStart + content.length,
  }
}

function prefixLines(
  value: string,
  start: number,
  end: number,
  linePrefix: string | ((index: number) => string),
  placeholder: string,
): TextEditResult {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
  const rawLineEnd = value.indexOf('\n', end)
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd
  const selectedBlock = value.slice(lineStart, lineEnd)

  const lines = (selectedBlock || placeholder).split('\n')
  const formatted = lines
    .map((line, index) => {
      const prefix = typeof linePrefix === 'function' ? linePrefix(index) : linePrefix
      return `${prefix}${line}`
    })
    .join('\n')

  const next = value.slice(0, lineStart) + formatted + value.slice(lineEnd)
  return {
    value: next,
    selectionStart: lineStart,
    selectionEnd: lineStart + formatted.length,
  }
}

function insertBlock(
  value: string,
  start: number,
  end: number,
  snippet: string,
  selectOffsetStart: number,
  selectOffsetEnd: number,
): TextEditResult {
  const before = value.slice(0, start)
  const after = value.slice(end)
  const leadBreak = before.length === 0 ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const trailBreak = after.length === 0 ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
  const insertedAt = before.length + leadBreak.length
  return {
    value: before + leadBreak + snippet + trailBreak + after,
    selectionStart: insertedAt + selectOffsetStart,
    selectionEnd: insertedAt + selectOffsetEnd,
  }
}

export function applyMarkdownFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownAction,
): TextEditResult {
  switch (action) {
    case 'bold':
      return wrapInline(value, selectionStart, selectionEnd, '**', '**', 'văn bản in đậm')
    case 'italic':
      return wrapInline(value, selectionStart, selectionEnd, '_', '_', 'văn bản in nghiêng')
    case 'h2':
      return prefixLines(value, selectionStart, selectionEnd, '## ', 'Tiêu đề mục')
    case 'h3':
      return prefixLines(value, selectionStart, selectionEnd, '### ', 'Tiêu đề phụ')
    case 'ul':
      return prefixLines(value, selectionStart, selectionEnd, '- ', 'Mục danh sách')
    case 'ol':
      return prefixLines(value, selectionStart, selectionEnd, (i) => `${i + 1}. `, 'Bước thực hiện')
    case 'quote':
      return prefixLines(value, selectionStart, selectionEnd, '> ', 'Lưu ý y khoa quan trọng')
    case 'code': {
      const selected = value.slice(selectionStart, selectionEnd)
      if (selected && !selected.includes('\n')) {
        return wrapInline(value, selectionStart, selectionEnd, '`', '`', 'công thức')
      }
      const inner = selected || 'Liều dùng = Cân nặng (kg) × 15 mg/kg'
      const block = `\`\`\`\n${inner}\n\`\`\``
      return insertBlock(value, selectionStart, selectionEnd, block, 4, 4 + inner.length)
    }
    case 'table': {
      const snippet = [
        '| Chỉ số | Kết quả | Khoảng tham chiếu |',
        '| :--- | :---: | :--- |',
        '| Đường huyết đói | 5,4 mmol/L | 3,9 – 5,5 mmol/L |',
      ].join('\n')
      return insertBlock(value, selectionStart, selectionEnd, snippet, 2, 8)
    }
  }
}

export function sanitizeImageAlt(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '')
  const cleaned = withoutExt.replace(/[[\]\r\n]+/g, ' ').trim()
  return cleaned || 'mô tả'
}

export function insertImageMarkdown(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  url: string,
  alt = 'mô tả',
): TextEditResult {
  const safeAlt = alt.replace(/[[\]\r\n]+/g, ' ').trim() || 'mô tả'
  const markdown = `![${safeAlt}](${url})`
  const before = value.slice(0, selectionStart)
  const after = value.slice(selectionEnd)
  const lead = before.length === 0 || before.endsWith('\n') ? '' : '\n'
  const trail = after.length === 0 || after.startsWith('\n') ? '' : '\n'
  const next = before + lead + markdown + trail + after
  const caret = before.length + lead.length + markdown.length
  return {
    value: next,
    selectionStart: caret,
    selectionEnd: caret,
  }
}

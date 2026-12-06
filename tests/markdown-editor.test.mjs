import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { transformWithOxc } from 'vite'

const utilsSource = stripTypeScriptTypes(
  await readFile(new URL('../src/features/posts/markdown-utils.ts', import.meta.url), 'utf8'),
)
const utilsModule = new SourceTextModule(utilsSource, { context: createContext({}) })
await utilsModule.link((specifier) => {
  throw new Error(`Unexpected import in markdown-utils: ${specifier}`)
})
await utilsModule.evaluate()

const { applyMarkdownFormat } = utilsModule.namespace

const editorSource = await readFile(new URL('../src/features/posts/MarkdownEditor.tsx', import.meta.url), 'utf8')
const { code: editorCode } = await transformWithOxc(editorSource, 'MarkdownEditor.tsx', {
  jsx: { runtime: 'automatic' },
})

async function mountEditor({ initialValue = '' } = {}) {
  let value = initialValue
  const hooks = []
  let cursor = 0
  let seq = 0
  const react = {
    useId: () => `editor-${++seq}`,
    useRef: (initial) => {
      const idx = cursor++
      if (!(idx in hooks)) hooks[idx] = { current: initial }
      return hooks[idx]
    },
    useState: (initial) => {
      const idx = cursor++
      if (!(idx in hooks)) hooks[idx] = { value: typeof initial === 'function' ? initial() : initial }
      return [
        hooks[idx].value,
        (next) => {
          hooks[idx].value = typeof next === 'function' ? next(hooks[idx].value) : next
        },
      ]
    },
  }
  const deps = {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'lucide-react': Object.fromEntries(
      [
        'AlertTriangle',
        'Bold',
        'Code2',
        'Eye',
        'Heading2',
        'Heading3',
        'Italic',
        'List',
        'ListOrdered',
        'PenLine',
        'Quote',
        'Table2',
      ].map((k) => [k, k]),
    ),
    '../../components/domain': { Markdown: 'Markdown' },
    '../../components/ui': { Button: 'Button', IconButton: 'IconButton' },
    '../../lib/utils': { cn: (...parts) => parts.filter(Boolean).join(' ') },
    './markdown-utils': { applyMarkdownFormat },
  }
  const context = createContext({
    Error,
    requestAnimationFrame: (fn) => fn(),
  })
  const mod = new SourceTextModule(editorCode, { context })
  await mod.link((specifier) => {
    const exports = deps[specifier]
    assert.ok(exports, `Unexpected import in MarkdownEditor: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
    }, { context })
  })
  await mod.evaluate()

  let tree
  function render() {
    cursor = 0
    tree = mod.namespace.MarkdownEditor({
      label: 'Nội dung',
      value,
      onChange: (next) => {
        value = next
      },
      max: 50_000,
    })
    return tree
  }

  function findAll(predicate, node, acc = []) {
    if (!node || typeof node !== 'object') return acc
    if (Array.isArray(node)) {
      for (const child of node) findAll(predicate, child, acc)
      return acc
    }
    if (predicate(node)) acc.push(node)
    findAll(predicate, node.props?.children, acc)
    return acc
  }

  render()
  return {
    getValue: () => value,
    render,
    find: (predicate) => findAll(predicate, tree)[0],
    findAll: (predicate) => findAll(predicate, tree),
  }
}

test('applyMarkdownFormat handles inline, heading, list, quote, code formula, and clinical table', () => {
  const bold = applyMarkdownFormat('Paracetamol 500mg', 0, 11, 'bold')
  assert.equal(bold.value, '**Paracetamol** 500mg')

  const italic = applyMarkdownFormat('Lưu ý', 0, 5, 'italic')
  assert.equal(italic.value, '_Lưu ý_')

  const h2 = applyMarkdownFormat('Chẩn đoán', 0, 9, 'h2')
  assert.equal(h2.value, '## Chẩn đoán')

  const h3 = applyMarkdownFormat('Phác đồ', 0, 7, 'h3')
  assert.equal(h3.value, '### Phác đồ')

  const ul = applyMarkdownFormat('Sốt\nHo', 0, 6, 'ul')
  assert.equal(ul.value, '- Sốt\n- Ho')

  const ol = applyMarkdownFormat('Bước A\nBước B', 0, 13, 'ol')
  assert.equal(ol.value, '1. Bước A\n2. Bước B')

  const quote = applyMarkdownFormat('Gọi 115 khi khó thở', 0, 19, 'quote')
  assert.equal(quote.value, '> Gọi 115 khi khó thở')

  const code = applyMarkdownFormat('CrCl = ((140 - tuổi) × cân nặng) / (72 × SCr)', 0, 45, 'code')
  assert.equal(code.value, '`CrCl = ((140 - tuổi) × cân nặng) / (72 × SCr)`')

  const multiLineCode = applyMarkdownFormat('Dòng 1\nDòng 2', 0, 13, 'code')
  assert.equal(multiLineCode.value, '```\nDòng 1\nDòng 2\n```')

  const table = applyMarkdownFormat('Kết quả xét nghiệm:', 19, 19, 'table')
  assert.ok(table.value.includes('| Chỉ số | Kết quả | Khoảng tham chiếu |'))
})

test('MarkdownEditor preserves long medical text in Preview', async () => {
  const longMedicalText = [
    '## Đánh giá chức năng thận',
    '',
    'Công thức Cockcroft-Gault:',
    '',
    '```',
    'CrCl = ((140 - Tuổi) × Cân nặng [kg]) / (72 × Creatinine huyết thanh [mg/dL])',
    '```',
    '',
    '| Chỉ số | Kết quả | Khoảng tham chiếu |',
    '| :--- | :---: | :--- |',
    '| Creatinine | 1.1 mg/dL | 0.7 – 1.3 mg/dL |',
  ].join('\n')

  const editor = await mountEditor({ initialValue: longMedicalText })
  assert.equal(editor.find((n) => n.type === 'input' && n.props?.type === 'file'), undefined)

  const previewTab = editor.find((n) => n.type === 'button' && n.props?.role === 'tab' && JSON.stringify(n.props.children).includes('Xem trước'))
  assert.ok(previewTab)
  previewTab.props.onClick()
  editor.render()

  const previewMarkdown = editor.find((n) => n.type === 'Markdown')
  assert.ok(previewMarkdown)
  assert.equal(previewMarkdown.props.children, editor.getValue())
})

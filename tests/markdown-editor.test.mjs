import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { transformWithOxc } from 'vite'

const settle = () => new Promise((resolve) => setImmediate(resolve))

const utilsSource = stripTypeScriptTypes(
  await readFile(new URL('../src/features/posts/markdown-utils.ts', import.meta.url), 'utf8'),
)
const utilsModule = new SourceTextModule(utilsSource, { context: createContext({}) })
await utilsModule.link((specifier) => {
  throw new Error(`Unexpected import in markdown-utils: ${specifier}`)
})
await utilsModule.evaluate()

const { applyMarkdownFormat, insertImageMarkdown, sanitizeImageAlt } = utilsModule.namespace

const uploadSource = stripTypeScriptTypes(
  await readFile(new URL('../src/features/posts/image-upload.ts', import.meta.url), 'utf8'),
)

async function loadImageUploadHelpers() {
  class MockHttpApiError extends Error {
    constructor(status, message, code) {
      super(message)
      this.status = status
      this.code = code
    }
  }
  const deps = {
    axios: { default: { post: async () => ({ data: {} }) } },
    '../../lib/api-client': { HttpApiError: MockHttpApiError },
    '../../lib/utils': { LIMITS: { fileSizeMB: 10 }, readImageFile: async () => 'data:image/png;base64,AAA' },
    '../../store/auth': { useAuthStore: { getState: () => ({ accessToken: null }) } },
  }
  const context = createContext({ FormData: class {} })
  const mod = new SourceTextModule(uploadSource, {
    context,
    initializeImportMeta(meta) {
      meta.env = {}
    },
  })
  await mod.link((specifier) => {
    const exports = deps[specifier]
    assert.ok(exports, `Unexpected import in image-upload: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
    }, { context })
  })
  await mod.evaluate()
  return mod.namespace
}

const editorSource = await readFile(new URL('../src/features/posts/MarkdownEditor.tsx', import.meta.url), 'utf8')
const { code: editorCode } = await transformWithOxc(editorSource, 'MarkdownEditor.tsx', {
  jsx: { runtime: 'automatic' },
})

async function mountEditor({ initialValue = '', onImageUpload } = {}) {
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
        'ImagePlus',
        'Italic',
        'List',
        'ListOrdered',
        'Loader2',
        'PenLine',
        'Quote',
        'Table2',
        'UploadCloud',
      ].map((k) => [k, k]),
    ),
    '../../components/domain': { Markdown: 'Markdown' },
    '../../components/ui': { Button: 'Button', IconButton: 'IconButton' },
    '../../lib/utils': { LIMITS: { fileSizeMB: 10 }, cn: (...parts) => parts.filter(Boolean).join(' ') },
    './image-upload': { defaultImageUpload: async () => 'https://example.com/default.png' },
    './markdown-utils': { applyMarkdownFormat, insertImageMarkdown, sanitizeImageAlt },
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
      onImageUpload,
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

test('insertImageMarkdown and sanitizeImageAlt produce valid Markdown image syntax at cursor', () => {
  assert.equal(sanitizeImageAlt('x-quang_[phổi].webp'), 'x-quang_ phổi')
  const res = insertImageMarkdown('Đoạn 1\n\nĐoạn 2', 7, 7, 'https://media.mediq.health/images/display/abc.webp', 'mô tả')
  assert.equal(res.value, 'Đoạn 1\n![mô tả](https://media.mediq.health/images/display/abc.webp)\nĐoạn 2')
})

test('validateImageFile enforces JPEG/PNG/WEBP/GIF and 10MB client checks (CI-05)', async () => {
  const { validateImageFile } = await loadImageUploadHelpers()
  assert.doesNotThrow(() => validateImageFile({ name: 'don-thuoc.webp', type: 'image/webp', size: 1024 * 1024 }))
  assert.throws(
    () => validateImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }),
    (err) => err.code === 'UNSUPPORTED_FILE_TYPE',
  )
  assert.throws(
    () => validateImageFile({ name: 'huge.png', type: 'image/png', size: 11 * 1024 * 1024 }),
    (err) => err.code === 'FILE_TOO_LARGE',
  )
})

test('MarkdownEditor uploads dropped/selected image via onImageUpload and preserves long medical text in Preview', async () => {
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

  const uploadedFiles = []
  const editor = await mountEditor({
    initialValue: longMedicalText,
    onImageUpload: async (file) => {
      uploadedFiles.push(file.name)
      return 'https://media.mediq.health/images/display/lab-01.webp'
    },
  })

  const fileInput = editor.find((n) => n.type === 'input' && n.props?.type === 'file')
  assert.ok(fileInput)
  fileInput.props.onChange({
    target: { files: [{ name: 'xet-nghiem-mau.png', type: 'image/png', size: 2048 }] },
  })
  await settle()
  editor.render()

  assert.deepEqual(uploadedFiles, ['xet-nghiem-mau.png'])
  assert.ok(editor.getValue().includes('![xet-nghiem-mau](https://media.mediq.health/images/display/lab-01.webp)'))
  assert.ok(editor.getValue().includes('| Creatinine | 1.1 mg/dL | 0.7 – 1.3 mg/dL |'))

  const previewTab = editor.find((n) => n.type === 'button' && n.props?.role === 'tab' && JSON.stringify(n.props.children).includes('Xem trước'))
  assert.ok(previewTab)
  previewTab.props.onClick()
  editor.render()

  const previewMarkdown = editor.find((n) => n.type === 'Markdown')
  assert.ok(previewMarkdown)
  assert.equal(previewMarkdown.props.children, editor.getValue())
})

test('MarkdownEditor displays upload error alert when onImageUpload rejects', async () => {
  const editor = await mountEditor({
    initialValue: 'Nội dung mẫu',
    onImageUpload: async () => {
      throw new Error('Dung lượng ảnh vượt quá 10 MB.')
    },
  })
  const fileInput = editor.find((n) => n.type === 'input' && n.props?.type === 'file')
  fileInput.props.onChange({
    target: { files: [{ name: 'big.png', type: 'image/png', size: 2048 }] },
  })
  await settle()
  editor.render()
  const alertNode = editor.find((n) => n.props?.role === 'alert')
  assert.ok(alertNode)
  assert.ok(JSON.stringify(alertNode.props.children).includes('Dung lượng ảnh vượt quá 10 MB.'))
  assert.equal(editor.getValue(), 'Nội dung mẫu')
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { transformWithOxc } from 'vite'

async function load(path, dependencies = {}) {
  const context = createContext({ URLSearchParams })
  const source = await readFile(new URL('../src/' + path, import.meta.url), 'utf8')
  const code = path.endsWith('.tsx')
    ? (await transformWithOxc(source, path, { jsx: { runtime: 'automatic' } })).code
    : stripTypeScriptTypes(source)
  const module = new SourceTextModule(code, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, 'Unexpected dependency ' + specifier)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}

const utils = await load('lib/utils.ts')
const components = (...names) => Object.fromEntries(names.map((name) => [name, name]))
const jsx = (type, props) => ({ type, props })

// Exercise real queue handlers, hooks and adapters with controlled rendering and API responses.
async function openReport(status = 'REVIEWING', target = { id: 'c', targetType: 'COMMENT', status: 'ACTIVE', rootId: 'a', rootType: 'ARTICLE', author: { id: 'u' } }) {
  const report = { id: 'r', status, target, targetType: target.targetType, targetId: target.id, reporter: { id: 'p' }, reason: 'Spam', history: [], updatedAt: '2026-11-01T12:00:00Z' }
  const reads = [], writes = [], states = [], messages = []
  let cursor, nodes, params = new URLSearchParams({ status, page: '3', relatedUserId: 'u' })
  const api = await load('api/admin-reports.ts', { './client': { apiRequest(request) {
    if (request.method === 'POST') {
      writes.push(structuredClone(request))
      const next = { review: 'REVIEWING', reopen: 'REVIEWING', resolve: 'RESOLVED', reject: 'REJECTED' }
      return { status: next[request.url.split('/').at(-1)] ?? 'DELETED' }
    }
    reads.push(request)
    return { '/admin/reports': { items: [report] }, '/admin/reports/r': report, '/admin/reports/r/images': { images: [] } }[request.url]
  } } })
  const hooks = await load('hooks/use-admin-reports.ts', {
    '../api/admin-reports': api,
    './use-admin': {
      useAdminQuery: (_, fn) => ({ isSuccess: true, data: fn(new AbortController().signal) }),
      useAdminMutation: (fn) => ({ mutate: (input, options) => options.onSuccess(fn(input)), mutateAsync: fn }),
    },
  })
  const dependencies = {
    react: { useState(initial) {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], (value) => { states[index] = value }]
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-router': { Link: 'Link', useNavigate: () => () => {}, useSearchParams: () => [params, (next) => { params = next }] },
    'lucide-react': components('Check', 'ExternalLink', 'ShieldAlert', 'Trash2'),
    '../../api/client': { HttpApiError: Error },
    '../../components/ui': { ...components('Button', 'Drawer', 'ErrorBanner', 'InfoBox', 'Modal', 'Select', 'Tabs', 'Textarea', 'TextInput'), toast: { success: (text) => messages.push(text) } },
    '../../components/domain': components('ImageGrid', 'StatusBadge'),
    '../../lib/utils': { ...utils, formatDateTime: () => '' },
    '../../store/auth': { useAuthStore: (select) => select({ currentUser: { id: 'admin' } }) },
    '../../hooks/use-admin-accounts': { useAdminAccount: () => ({}) },
    '../../hooks/use-admin-reports': hooks,
    './Accounts': components('SuspendModal'),
    './Shared': components('AdminError', 'AdminLoading', 'QueuePagination', 'PageTitle', 'Table', 'TableCell'),
  }
  const removal = await load('pages/admin/RemovalModal.tsx', dependencies)
  const page = await load('pages/admin/Reports.tsx', { ...dependencies, './RemovalModal': removal })
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node?.props) return
    if (typeof node.type === 'function') return visit(node.type(node.props))
    nodes.push(node)
    visit(node.props.children)
    visit(node.props.footer)
  }
  function render() {
    cursor = 0
    nodes = []
    visit(page.ReportsQueuePage())
  }
  const find = (type, text) => nodes.find((n) => n.type === type && (!text || n.props.children === text))?.props
  render()
  find('tr').onClick()
  render()
  return { reads, writes, messages, report, render, find, button: (label) => find('Button', label) }
}

test('report list preserves account scope across filters, resets page and opens comment context', async () => {
  const { reads, find, render } = await openReport()
  assert.equal(reads[0].params.page, 3)
  assert.equal(reads.at(-1).url, '/admin/reports/r/images')
  assert.equal(find('Link').to, '/articles/a')
  find('Select').onChange({ target: { value: 'COMMENT' } })
  render()
  assert.deepEqual({ ...reads.findLast((request) => request.params).params }, {
    status: 'REVIEWING', targetType: 'COMMENT', page: 1, size: 20, relatedUserId: 'u',
  })
})

test('report transitions post without a body and leave the drawer open only for further review', async () => {
  for (const [status, label, action] of [
    ['PENDING', 'Tiếp nhận xử lý', 'review'], ['REJECTED', 'Mở lại báo cáo', 'reopen'],
    ['REVIEWING', 'Hoàn tất', 'resolve'], ['REVIEWING', 'Bác bỏ', 'reject'],
  ]) {
    const { button, writes, render, find } = await openReport(status)
    if (status !== 'REVIEWING') assert.equal(button('Gỡ nội dung'), undefined)
    button(label).onClick()
    assert.deepEqual(writes, [{ method: 'POST', url: '/admin/reports/r/' + action }])
    render()
    assert.equal(!!find('Drawer'), status !== 'REVIEWING')
  }
  const { button } = await openReport('RESOLVED')
  assert.equal(button('Mở lại báo cáo'), undefined)
  assert.equal(button('Gỡ nội dung'), undefined)
})

test('deleted targets and accounts skip image requests and prevent removal, administrators cannot be suspended', async () => {
  for (const target of [
    { id: 'q', targetType: 'QUESTION', status: 'DELETED' },
    { id: 'u', targetType: 'ACCOUNT', status: 'ACTIVE', account: { id: 'u', role: 'ADMIN', status: 'ACTIVE' } },
  ]) {
    const { reads, button } = await openReport('REVIEWING', target)
    assert.ok(!reads.some(({ url }) => url.endsWith('/images')))
    if (target.targetType === 'ACCOUNT') assert.equal(button('Gỡ nội dung'), undefined)
    else assert.equal(button('Gỡ nội dung').disabled, true)
    assert.equal(button('Tạm khoá tài khoản'), undefined)
    assert.ok(button('Hoàn tất'))
  }
})

test('removal requires an audit reason and lets the server close the affected reports', async () => {
  const { button, find, render, reads, writes, messages } = await openReport()
  button('Gỡ nội dung').onClick()
  reads.length = 0
  render()
  assert.equal(reads.some(({ url }) => url.endsWith('/images')), false)
  for (const value of ['   ', 'x'.repeat(1001), '  Spam  ']) {
    find('Textarea').onChange({ target: { value } })
    render()
    const confirm = button('Xác nhận gỡ vĩnh viễn')
    assert.equal(confirm.disabled, value !== '  Spam  ')
    await confirm.onClick()
  }
  assert.deepEqual(writes, [{ method: 'POST', url: '/admin/content-removals', data: { contentType: 'COMMENT', contentId: 'c', reason: 'Spam' } }])
  assert.equal(messages.length, 1)
  render()
  assert.equal(find('Drawer'), undefined)
})

test('refreshing after another moderator acts dismisses stale removal prompts', async () => {
  for (const change of [{ status: 'REJECTED' }, { target: { id: 'c', targetType: 'COMMENT', status: 'DELETED' } }]) {
    const { button, find, render, report } = await openReport()
    button('Gỡ nội dung').onClick()
    render()
    assert.ok(find('Modal'))
    Object.assign(report, change)
    render()
    assert.equal(find('Modal'), undefined)
    if (change.status) assert.equal(button('Gỡ nội dung'), undefined)
    else assert.equal(button('Gỡ nội dung').disabled, true)
  }
})

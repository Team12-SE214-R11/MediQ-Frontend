import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query'
import { transformWithOxc } from 'vite'

const { code: domainSource } = await transformWithOxc(await readFile(new URL('../src/components/domain.tsx', import.meta.url), 'utf8'), 'domain.tsx', { jsx: { runtime: 'automatic' } })
const hookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/use-bookmarks.ts', import.meta.url), 'utf8'))
const apiSource = stripTypeScriptTypes(await readFile(new URL('../src/api/bookmarks.ts', import.meta.url), 'utf8'))
const doctor = { id: '46a6023f-796b-4b7f-a7f5-93982fa7d777', username: 'bacsi_mau', displayName: 'Bác sĩ mẫu', role: 'VERIFIED_DOCTOR', status: 'ACTIVE' }

async function loadModule(source, dependencies) {
  const context = createContext({})
  const module = new SourceTextModule(source, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}

async function harness({ viewer = { id: 'member-a', role: 'NORMAL_USER', status: 'ACTIVE' } } = {}) {
  const requests = [], mutations = [], hookCalls = []
  const state = { currentUser: viewer, isAuthenticated: !!viewer }
  const useAuthStore = (select) => select(state)
  useAuthStore.getState = () => state
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } })
  const api = await loadModule(apiSource, { './client': { apiRequest: async (config) => {
    requests.push(config)
    return { ...config.data, bookmarkedAt: null }
  } } })
  const hooks = await loadModule(hookSource, {
    '@tanstack/react-query': {
      useQueryClient: () => { hookCalls.push('useQueryClient'); return client },
      useQuery: (options) => new QueryObserver(client, options).getCurrentResult(),
      useInfiniteQuery: () => { throw new Error('A bookmark button must not fetch the collection') },
      useIsMutating: (filters) => client.isMutating(filters),
      useMutation: (options) => {
        const observer = new MutationObserver(client, options)
        return { mutate: (input) => { mutations.push(observer.mutate(input)) } }
      },
    },
    '../api/bookmarks': api,
    '../components/ui': { toast: { success() {}, error() {} } },
    '../store/auth': { useAuthStore },
  })
  const names = (values) => Object.fromEntries(values.split(' ').map((name) => [name, name]))
  const module = await loadModule(domainSource, {
    react: { useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' },
    'lucide-react': names('ArrowBigDown ArrowBigUp Bookmark BookmarkCheck Camera ChevronLeft ChevronRight Clock Flag History ImagePlus Info MessageSquare MoreHorizontal Pencil Pin RotateCw ShieldCheck Stethoscope Trash2 X ZoomIn ZoomOut'),
    'react-markdown': { default: 'ReactMarkdown', defaultUrlTransform: (url) => url },
    'react-router': { Link: 'Link', useNavigate: () => () => {} },
    'remark-gfm': { default: () => {} },
    '../lib/utils': {
      LIMITS: {}, cn: (...parts) => parts.filter(Boolean).join(' '), excerpt: (text) => text,
      formatDateTime: (date) => date, maskLicense: () => '******1234', readImageFile() {}, readingMinutes: () => 1, timeAgo: () => 'Vừa xong',
    },
    '../mock/store': {
      accountById: () => doctor, activeComments: () => [], api: {}, call() {},
      displayNameOf: (account) => account?.displayName ?? 'Tài khoản đã xoá',
      doctorProfileOf: () => ({ title: 'Bác sĩ', specialty: 'Tim mạch', workplace: 'Bệnh viện mẫu', license: '12345678' }),
      hasDoctorAnswer: () => false, isVerifiedDoctor: (account) => account?.role === 'VERIFIED_DOCTOR',
      myVote: () => 0, scoreOf: () => ({ score: 0 }), useCurrentUser: () => viewer, useDb: () => ({ tags: [] }),
    },
    './ui': { ...names('Avatar Badge Button IconButton Modal Textarea'), toast: { success() {}, error() {} }, useAction: () => ({}) },
    '../hooks/use-bookmarks': hooks,
    '../store/auth': { useAuthStore },
  })
  function render(node) {
    if (!node || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(render)
    if (typeof node.type === 'function') return render(node.type(node.props))
    return { ...node, props: { ...node.props, children: render(node.props?.children) } }
  }
  function nodes(tree) {
    if (!tree || typeof tree !== 'object') return []
    if (Array.isArray(tree)) return tree.flatMap(nodes)
    return [tree, ...nodes(tree.props?.children)]
  }
  return {
    module, requests, hookCalls, render: (component, props) => render({ type: module[component], props }), nodes,
    settle: () => Promise.all(mutations), dispose: () => client.clear(),
  }
}

test('legacy mock question cards never mount bookmark API hooks or expose a live save action', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  const tree = h.render('QuestionCard', { post: { id: 'mock-question', authorId: doctor.id, title: 'Câu hỏi mẫu', body: 'Nội dung mẫu', createdAt: '2026-12-06T00:00:00Z', tagIds: [], images: [] } })
  const buttons = h.nodes(tree).filter((node) => node.type === 'button')
  assert.equal(buttons.some((button) => ['Lưu', 'Bỏ lưu'].includes(button.props['aria-label'])), false)
  for (const button of buttons) button.props.onClick?.({ preventDefault() {}, stopPropagation() {} })
  await h.settle()
  assert.equal(h.hookCalls.length, 0)
  assert.equal(h.requests.length, 0)
})

test('UUID-shaped mock IDs still require an explicit API opt-in', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  assert.equal(h.render('BookmarkButton', { postId: doctor.id, targetType: 'ARTICLE' }), null)
  assert.equal(h.render('BookmarkButton', { postId: doctor.id, targetType: 'ARTICLE', apiBacked: false }), null)
  assert.equal(h.hookCalls.length, 0)
  assert.equal(h.requests.length, 0)
})

test('API-backed bookmark buttons send the desired state and correct content target', async (t) => {
  for (const [targetType, initialBookmarked] of [['ARTICLE', false], ['QUESTION', true]]) {
    const h = await harness()
    t.after(h.dispose)
    const targetId = `api-${targetType.toLowerCase()}`
    const tree = h.render('BookmarkButton', { postId: targetId, targetType, initialBookmarked, apiBacked: true })
    const button = h.nodes(tree).find((node) => node.type === 'button')
    assert.ok(button)
    assert.equal(button.props['aria-pressed'], initialBookmarked)
    let prevented = false, stopped = false
    button.props.onClick({ preventDefault() { prevented = true }, stopPropagation() { stopped = true } })
    await h.settle()
    assert.ok(prevented && stopped)
    assert.equal(h.requests.length, 1)
    assert.equal(h.requests[0].method, 'PUT')
    assert.equal(h.requests[0].url, '/bookmarks')
    assert.deepEqual({ ...h.requests[0].data }, { targetType, targetId, bookmarked: !initialBookmarked })
  }
})

test('mock doctor author links stay on mock user profiles', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  const tree = h.render('AuthorLine', { account: doctor, date: '2026-12-06T00:00:00Z' })
  const links = h.nodes(tree).filter((node) => node.type === 'Link')
  assert.deepEqual(links.map((link) => link.props.to), [`/users/${doctor.username}`])
  assert.equal(h.requests.length, 0)
})

test('mock doctor badge modal never links to the real doctor API page', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  const tree = h.render('DoctorBadge', { account: doctor })
  assert.equal(h.nodes(tree).some((node) => node.type === 'Link' && node.props.to?.startsWith('/doctor/')), false)
  assert.equal(h.requests.length, 0)
})

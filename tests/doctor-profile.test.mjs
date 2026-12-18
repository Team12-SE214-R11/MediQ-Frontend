import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { InfiniteQueryObserver, MutationObserver, QueryClient, QueryObserver } from '@tanstack/react-query'
import { transformWithOxc } from 'vite'

const apiSource = stripTypeScriptTypes(await readFile(new URL('../src/api/doctors.ts', import.meta.url), 'utf8'))
const hookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/use-doctor-profile.ts', import.meta.url), 'utf8'))
const { code: pageSource } = await transformWithOxc(await readFile(new URL('../src/pages/doctor-profile.tsx', import.meta.url), 'utf8'), 'doctor-profile.tsx', { jsx: { runtime: 'automatic' } })
const doctorId = '46a6023f-796b-4b7f-a7f5-93982fa7d777'
const viewerId = 'c33f1067-8c72-42b3-b8ec-46238902f331'
const settle = () => new Promise((resolve) => setImmediate(resolve))

class HttpApiError extends Error {
  constructor(status, message, code = 'REQUEST_FAILED') {
    super(message)
    this.status = status
    this.code = code
  }
}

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

async function until(predicate) {
  for (let i = 0; i < 50 && !predicate(); i++) await settle()
  assert.ok(predicate(), 'The expected asynchronous state was not reached')
}

function fixture() {
  const user = { id: doctorId, username: 'bacsi_mau', displayName: 'Bác sĩ mẫu', avatarUrl: null, verifiedDoctor: true }
  return {
    user: { ...user, bio: 'Giới thiệu mẫu.', status: 'ACTIVE', doctorProfileUrl: `/doctors/${doctorId}` },
    profile: {
      profileId: '80f35ec1-359c-42c8-a868-ceb8eaf973e5', user,
      professionalTitle: 'Bác sĩ chuyên khoa I', specialty: 'Tim mạch', workplace: 'Bệnh viện mẫu',
      practiceStartYear: 2016, experienceYears: 10, licenseNumberMasked: '******1234',
      bio: 'Giới thiệu mẫu.', activeArticleCount: 8, verificationStatus: 'APPROVED', hidden: false, revokedLabel: null,
    },
  }
}

// Execute the real adapter, hook, query/mutation observers, and page handlers.
// Only the React rendering boundary and network transport are controlled here.
async function createPage({ viewer = { id: viewerId, role: 'NORMAL_USER' }, data = fixture(), transport } = {}) {
  const requests = [], toasts = [], observers = [], subscriptions = [], states = []
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } })
  let queryCursor = 0, stateCursor = 0, mutation, tree
  const api = await loadModule(apiSource, {
    './client': { apiRequest: async (config) => {
      requests.push(config)
      if (transport) return transport(config, data)
      if (config.url === `/doctors/${doctorId}`) return data.profile
      if (config.url === `/users/${doctorId}`) return data.user
      if (config.url === `/doctors/${doctorId}/articles`) return data.articlePages?.[config.params.cursor ? 1 : 0] ?? {
        items: [{ id: 'article-1' }], size: 20, nextCursor: null, hasMore: false,
      }
      if (config.url === '/doctors/me/visibility') {
        data.profile = { ...data.profile, hidden: config.data.hidden }
        return { hidden: config.data.hidden, consentVersion: 'v1.1', consentedAt: '2026-12-06T00:00:00Z' }
      }
      throw new Error(`Unexpected API request: ${config.url}`)
    } },
  })
  const hooks = await loadModule(hookSource, {
    '@tanstack/react-query': {
      useQuery(options) {
        const index = queryCursor++
        if (!observers[index]) {
          observers[index] = new QueryObserver(client, options)
          subscriptions.push(observers[index].subscribe(() => {}))
        } else observers[index].setOptions(options)
        return observers[index].getCurrentResult()
      },
      useMutation(options) {
        if (!mutation) mutation = new MutationObserver(client, options)
        else mutation.setOptions(options)
        return { ...mutation.getCurrentResult(), mutateAsync: (input) => mutation.mutate(input), reset: () => mutation.reset() }
      },
      useInfiniteQuery(options) {
        const index = queryCursor++
        if (!observers[index]) {
          observers[index] = new InfiniteQueryObserver(client, options)
          subscriptions.push(observers[index].subscribe(() => {}))
        } else observers[index].setOptions(options)
        return observers[index].getCurrentResult()
      },
      useQueryClient: () => client,
    },
    '../api/doctors': api,
    '../api/client': { HttpApiError },
    '../store/auth': { useAuthStore: (select) => select({ currentUser: viewer }) },
  })
  const ui = Object.fromEntries(['Avatar', 'Badge', 'Breadcrumb', 'Button', 'Card', 'ErrorBanner', 'InfoBox', 'Modal', 'SkeletonList'].map((name) => [name, name]))
  const page = await loadModule(pageSource, {
    react: { useState(initial) {
      const index = stateCursor++
      if (!(index in states)) states[index] = initial
      return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    } },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' },
    'react-router': { Link: 'Link', useParams: () => ({ userId: doctorId }) },
    'lucide-react': { ShieldCheck: 'ShieldCheck' },
    '../api/client': { HttpApiError },
    '../components/domain': { ArticleCard: 'ArticleCard', Disclaimer: 'Disclaimer', ReportButton: 'ReportButton' },
    '../components/ui': { ...ui, toast: { success: (message) => toasts.push(message) } },
    '../hooks/use-doctor-profile': hooks,
    '../layouts': { NotFoundPage: 'NotFoundPage' },
  })
  function render() {
    queryCursor = 0
    stateCursor = 0
    tree = page.DoctorProfilePage()
    return tree
  }
  function nodes(node) {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap((child) => nodes(child))
    if (node.type === 'Modal' && !node.props.open) return []
    return [node, ...nodes(node.props?.children), ...nodes(node.props?.footer)]
  }
  function content(node) {
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (!node || typeof node !== 'object') return ''
    if (Array.isArray(node)) return node.map((child) => content(child)).join(' ')
    if (node.type === 'Modal' && !node.props.open) return ''
    return [node.type === 'ErrorBanner' ? node.props.message : '', content(node.props?.children), content(node.props?.footer)].join(' ')
  }
  async function ready() {
    await Promise.all(observers.filter((observer) => observer.options.enabled).map((observer) => observer.refetch()))
    await settle()
    render()
    if (observers[2]?.options.enabled) await observers[2].refetch()
    await settle()
    render()
  }
  render()
  return {
    render, ready, content: () => content(tree), requests, toasts, client,
    find: (predicate) => nodes(tree).find(predicate),
    dispose() { subscriptions.forEach((unsubscribe) => unsubscribe()); client.clear() },
  }
}

test('doctor API uses account UUID paths and forwards cancellation signals', async () => {
  const requests = []
  const { doctorApi } = await loadModule(apiSource, { './client': { apiRequest: async (config) => { requests.push(config); return {} } } })
  const signal = new AbortController().signal
  await doctorApi.getUser(doctorId, signal)
  await doctorApi.getProfile(doctorId, signal)
  await doctorApi.getProfile(`${doctorId}/?next=private#section`, signal)
  assert.equal(requests[0].url, `/users/${doctorId}`)
  assert.equal(requests[1].url, `/doctors/${doctorId}`)
  assert.equal(requests[2].url, `/doctors/${encodeURIComponent(`${doctorId}/?next=private#section`)}`)
  assert.ok(requests.every((request) => request.method === 'GET' && request.signal === signal))
})

test('doctor articles come from the doctor articles endpoint', async (t) => {
  const page = await createPage()
  t.after(() => page.dispose())
  await page.ready()
  assert.match(page.content(), /Bài viết chuyên môn \(\s*8\s*\)/)
  assert.ok(page.find((node) => node.type === 'ArticleCard' && node.props.item.id === 'article-1'))
  assert.doesNotMatch(page.content(), /chưa khả dụng/)
  assert.deepEqual(page.requests.map((request) => request.url).sort(), [`/doctors/${doctorId}`, `/users/${doctorId}`, `/doctors/${doctorId}/articles`].sort())
  assert.ok(page.requests.every((request) => request.signal instanceof AbortSignal))
})

test('doctorApi.listArticles calls /doctors/{id}/articles with the cursor', async () => {
  const requests = []
  const { doctorApi } = await loadModule(apiSource, { './client': { apiRequest: async (config) => { requests.push(config); return {} } } })
  await doctorApi.listArticles(doctorId, 'next-cursor')
  assert.equal(requests[0].url, `/doctors/${doctorId}/articles`)
  assert.equal(requests[0].params.cursor, 'next-cursor')
})

test('doctor articles load the next opaque cursor and retain the first page', async (t) => {
  const data = fixture()
  data.articlePages = [
    { items: [{ id: 'article-a' }], size: 20, nextCursor: 'opaque+/cursor=', hasMore: true },
    { items: [{ id: 'article-b' }], size: 20, nextCursor: null, hasMore: false },
  ]
  const page = await createPage({ data })
  t.after(() => page.dispose())
  await page.ready()
  const next = page.find((node) => node.type === 'Button' && node.props.children === 'Tải thêm bài viết')
  assert.ok(next)
  next.props.onClick()
  await until(() => { page.render(); return !!page.find((node) => node.type === 'ArticleCard' && node.props.item.id === 'article-b') })
  assert.ok(page.find((node) => node.type === 'ArticleCard' && node.props.item.id === 'article-a'))
  assert.equal(page.requests.at(-1).params.cursor, 'opaque+/cursor=')
  assert.equal(page.find((node) => node.type === 'Button' && node.props.children === 'Tải thêm bài viết'), undefined)
})

test('admin reads the doctor DTO without calling the member-only users API', async (t) => {
  const page = await createPage({ viewer: { id: viewerId, role: 'ADMIN' } })
  t.after(() => page.dispose())
  await page.ready()
  assert.deepEqual(page.requests.map((request) => request.url), [`/doctors/${doctorId}`, `/doctors/${doctorId}/articles`])
  assert.match(page.content(), /Bác sĩ mẫu/)
  assert.equal(page.find((node) => node.type === 'SkeletonList'), undefined)
})

for (const [label, doctorVerified, accountVerified, status, expected] of [
  ['approved backend-verified doctor', true, true, 'APPROVED', true],
  ['doctor DTO without verification', false, true, 'APPROVED', false],
  ['member profile without verification', true, false, 'APPROVED', false],
  ['revoked doctor with stale verification booleans', true, true, 'REVOKED', false],
]) {
  test(`badge follows backend verification for ${label}`, async (t) => {
    const data = fixture()
    data.profile.user.verifiedDoctor = doctorVerified
    data.user.verifiedDoctor = accountVerified
    data.profile.verificationStatus = status
    const page = await createPage({ data })
    t.after(() => page.dispose())
    await page.ready()
    const badge = page.find((node) => node.type === 'button' && node.props['aria-haspopup'] === 'dialog')
    assert.equal(!!badge, expected)
    assert.equal(page.find((node) => node.type === 'Avatar').props.ring, expected)
    if (!expected) assert.match(page.content(), /Không còn được xác minh/)
  })
}

test('hidden doctor profile never exposes workplace to another member', async (t) => {
  const data = fixture()
  data.profile.hidden = true
  const page = await createPage({ data })
  t.after(() => page.dispose())
  await page.ready()
  assert.ok(page.find((node) => node.type === 'NotFoundPage'))
  assert.doesNotMatch(page.content(), /Bệnh viện mẫu|Tim mạch|1234/)
  assert.equal(page.requests.some((request) => request.url.endsWith('/articles')), false)
})

for (const [label, viewer] of [
  ['owner', { id: doctorId, role: 'VERIFIED_DOCTOR' }],
  ['admin', { id: viewerId, role: 'ADMIN' }],
]) {
  test(`${label} can read a hidden doctor profile`, async (t) => {
    const data = fixture()
    data.profile.hidden = true
    const page = await createPage({ viewer, data })
    t.after(() => page.dispose())
    await page.ready()
    assert.equal(page.find((node) => node.type === 'NotFoundPage'), undefined)
    assert.match(page.content(), /Bệnh viện mẫu/)
    assert.match(page.content(), /Hồ sơ đang ẩn với thành viên khác/)
    assert.equal(!!page.find((node) => node.props?.role === 'switch'), label === 'owner')
  })
}

test('pending doctor requests show loading without a false missing-profile state', async (t) => {
  const page = await createPage({ transport: () => new Promise(() => {}) })
  t.after(() => page.dispose())
  assert.ok(page.find((node) => node.type === 'SkeletonList'))
  assert.equal(page.find((node) => node.type === 'NotFoundPage'), undefined)
})

test('doctor network failure preserves a retry action instead of an empty profile', async (t) => {
  const page = await createPage({ transport: async () => { throw new Error('Không kết nối được máy chủ.') } })
  t.after(() => page.dispose())
  await page.ready()
  assert.equal(page.find((node) => node.type === 'ErrorBanner').props.message, 'Không kết nối được máy chủ.')
  assert.equal(typeof page.find((node) => node.type === 'ErrorBanner').props.onRetry, 'function')
  assert.equal(page.find((node) => node.type === 'NotFoundPage'), undefined)
})

for (const status of [404, 422]) {
  test(`doctor ${status} response shows not found without retrying a client error`, async (t) => {
    const page = await createPage({ transport: async () => { throw new HttpApiError(status, 'Không tìm thấy hồ sơ.') } })
    t.after(() => page.dispose())
    await page.ready()
    assert.ok(page.find((node) => node.type === 'NotFoundPage'))
    assert.equal(page.requests.length, 2)
  })
}

test('failed visibility change shows its error without reporting success', async (t) => {
  const page = await createPage({ viewer: { id: doctorId, role: 'VERIFIED_DOCTOR' }, transport: async (config, data) => {
    if (config.method === 'PUT') throw new HttpApiError(503, 'Chưa thể cập nhật hiển thị.')
    if (config.url.endsWith('/articles')) return { items: [], size: 20, nextCursor: null, hasMore: false }
    return config.url.startsWith('/users/') ? data.user : data.profile
  } })
  t.after(() => page.dispose())
  await page.ready()
  page.find((node) => node.props?.role === 'switch').props.onChange({ target: { checked: false } })
  await until(() => { page.render(); return !!page.find((node) => node.type === 'ErrorBanner') })
  assert.equal(page.toasts.length, 0)
  assert.equal(page.find((node) => node.type === 'ErrorBanner').props.message, 'Chưa thể cập nhật hiển thị.')
  assert.equal(page.find((node) => node.props?.role === 'switch').props.checked, true)
})

test('consent-required visibility response asks for acceptance before retrying', async (t) => {
  const data = fixture()
  data.profile.hidden = true
  const page = await createPage({ viewer: { id: doctorId, role: 'VERIFIED_DOCTOR' }, data, transport: async (config, current) => {
    if (config.method === 'PUT') {
      if (!config.data.consentAccepted) throw new HttpApiError(409, 'Vui lòng đồng ý lại.', 'CONSENT_REQUIRED')
      current.profile = { ...current.profile, hidden: false }
      return { hidden: false, consentVersion: 'v1.1', consentedAt: '2026-12-06T00:00:00Z' }
    }
    if (config.url.endsWith('/articles')) return { items: [], size: 20, nextCursor: null, hasMore: false }
    return config.url.startsWith('/users/') ? current.user : current.profile
  } })
  t.after(() => page.dispose())
  await page.ready()
  page.find((node) => node.props?.role === 'switch').props.onChange({ target: { checked: true } })
  await until(() => { page.render(); return !!page.find((node) => node.type === 'Modal' && node.props.title === 'Đồng ý công khai thông tin hành nghề') })
  assert.equal(page.toasts.length, 0)
  assert.equal(page.requests.filter((request) => request.method === 'PUT').length, 1)
  let confirm = page.find((node) => node.type === 'Button' && node.props.children === 'Đồng ý và công khai')
  assert.equal(confirm.props.disabled, true)
  page.find((node) => node.type === 'input' && node.props.type === 'checkbox' && !node.props.role).props.onChange({ target: { checked: true } })
  page.render()
  confirm = page.find((node) => node.type === 'Button' && node.props.children === 'Đồng ý và công khai')
  assert.equal(confirm.props.disabled, false)
  confirm.props.onClick()
  await until(() => page.toasts.length === 1)
  page.render()
  const writes = page.requests.filter((request) => request.method === 'PUT')
  assert.equal(writes.length, 2)
  assert.equal(writes[1].data.hidden, false)
  assert.equal(writes[1].data.consentAccepted, true)
  assert.equal(page.find((node) => node.type === 'Modal' && node.props.title === 'Đồng ý công khai thông tin hành nghề'), undefined)
  assert.equal(page.find((node) => node.props?.role === 'switch').props.checked, true)
})

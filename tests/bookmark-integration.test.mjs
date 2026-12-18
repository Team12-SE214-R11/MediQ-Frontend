import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { MutationObserver, QueryClient, QueryObserver, skipToken } from '@tanstack/react-query'
import * as icons from 'lucide-react'
import { transformWithOxc } from 'vite'

const source = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8')
const bookmarkSource = stripTypeScriptTypes(await source('src/hooks/use-bookmarks.ts'))
const socialSource = stripTypeScriptTypes(await source('src/hooks/useSocialInteractions.ts'))
const adapterSource = stripTypeScriptTypes(await source('src/api/bookmarks.ts'))
const authSource = stripTypeScriptTypes(await source('src/store/auth.ts'))
const { code: domainSource } = await transformWithOxc(await source('src/components/domain.tsx'), 'domain.tsx', { jsx: { runtime: 'automatic' } })
const tick = () => new Promise((resolve) => setImmediate(resolve))
const names = (list) => Object.fromEntries(list.split(' ').map((name) => [name, name]))
const target = { targetType: 'ARTICLE', targetId: 'article-a' }
const bookmark = { ...target, contentAvailable: true, title: 'Bài viết mẫu', author: null, bookmarkedAt: '2026-12-12T06:00:00Z' }
const pages = (items) => ({ pages: [{ items, size: 20, nextCursor: null, hasMore: false }], pageParams: [null] })

async function until(predicate) {
  for (let attempt = 0; attempt < 30 && !predicate(); attempt++) await tick()
  assert.ok(predicate(), 'Chưa đạt trạng thái bất đồng bộ cần kiểm tra')
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

async function loadModule(code, dependencies) {
  const context = createContext({})
  const module = new SourceTextModule(code, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, `Import chưa được khai báo: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}

async function harness(transport) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } })
  const state = { currentUser: { id: 'member-a', role: 'NORMAL_USER', status: 'ACTIVE' }, isAuthenticated: true }
  const requests = [], notifications = [], mutations = [], observations = [], hookCalls = [], localCalls = []
  const useAuthStore = (select) => select(state)
  useAuthStore.getState = () => state
  const sharedUi = { toast: { success: (message) => notifications.push(['success', message]), error: (message) => notifications.push(['error', message]) } }
  const adapter = await loadModule(adapterSource, { './client': { apiRequest: async (config) => {
    requests.push(config)
    return transport ? transport(config) : { ...config.data, bookmarkedAt: config.data.bookmarked ? bookmark.bookmarkedAt : null }
  } } })
  const query = {
    useQueryClient: () => { hookCalls.push('queryClient'); return client },
    useInfiniteQuery: () => { throw new Error('Nút bookmark không tải toàn bộ danh sách') },
    useQuery: (options) => {
      const observer = new QueryObserver(client, options)
      observations.push(observer)
      return observer.getCurrentResult()
    },
    useIsMutating: (filters) => client.isMutating(filters),
    skipToken,
    useMutation: (options) => {
      const observer = new MutationObserver(client, options)
      return { mutate(input) { mutations.push(observer.mutate(input).catch((error) => error)) } }
    },
  }
  const bookmarks = await loadModule(bookmarkSource, {
    react: { useCallback: (callback) => callback, useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() },
    '@tanstack/react-query': query,
    '../api/bookmarks': adapter,
    '../components/ui': sharedUi,
    '../store/auth': { useAuthStore },
  })
  const social = await loadModule(socialSource, {
    '@tanstack/react-query': query,
    '../api/client': { apiClient: { toggleBookmark() { throw new Error('Phải dùng mutation chung theo tài khoản') } } },
    '../components/ui': sharedUi,
    '../lib/utils': { LIMITS: { pageSize: 20 } },
    './use-bookmarks': bookmarks,
  })
  const prototype = { id: 'prototype-member', role: 'NORMAL_USER', status: 'ACTIVE' }
  const auth = await loadModule(authSource, { zustand: { create: () => useAuthStore } })
  const domain = await loadModule(domainSource, {
    react: { useState: (value) => [typeof value === 'function' ? value() : value, () => {}], useRef: (value) => ({ current: value }), useEffect() {} },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' },
    'lucide-react': Object.fromEntries(Object.keys(icons).map((name) => [name, name])),
    'react-markdown': { default: 'ReactMarkdown', defaultUrlTransform: (url) => url },
    'react-router': { Link: 'Link', useNavigate: () => () => {} },
    'remark-gfm': { default: () => {} },
    '../features/posts/revision-diff': { diffImagesById() {}, diffLines() {} },
    '../features/reports/ReportModal': { ReportModal: 'ReportModal' },
    '../features/reports/report-utils': { normalizeReportTargetType: (value) => String(value).toUpperCase() },
    '../hooks/useArticles': { useDeleteArticle() {} },
    '../hooks/useQuestions': { useDeleteQuestion() {} },
    '../hooks/useSearch': { useDebouncedValue: (value) => value },
    '../hooks/useSocialInteractions': social,
    '../hooks/useTags': { useTags() {} },
    '../hooks/use-bookmarks': bookmarks,
    '../pages/admin/RemovalModal': { RemovalModal: 'RemovalModal' },
    '../store/auth': auth,
    '../lib/api-client': { apiClient: {} },
    '../hooks/useUploadImage': { mapImageUploadError() {}, useUploadImage() {} },
    '../lib/utils': {
      LIMITS: {}, cn: (...values) => values.filter(Boolean).join(' '), excerpt: (value) => value,
      formatDateTime: (value) => value, maskLicense: (value) => value, readingMinutes: () => 1, timeAgo: () => '', uid: () => '',
    },
    '../mock/store': {
      DELETED_NAME: 'Tài khoản đã xoá', accountById() {}, activeComments() {}, api: { toggleBookmark: (id) => { localCalls.push(id); return true } },
      call() {}, displayNameOf() {}, doctorProfileOf() {}, hasDoctorAnswer() {}, isBookmarked: () => false,
      isVerifiedDoctor: () => false, myVote() {}, scoreOf() {}, useCurrentUser: () => prototype, useDb: () => ({}),
    },
    './ui': { ...names('Avatar Badge Button ErrorBanner IconButton Modal Pagination SkeletonList Textarea'), ...sharedUi, useAction() {} },
  })
  const render = (props) => {
    let element = domain.BookmarkButton({ postId: target.targetId, targetType: target.targetType, ...props })
    while (typeof element?.type === 'function') element = element.type(element.props)
    return element
  }
  const click = (button) => button.props.onClick({ preventDefault() {}, stopPropagation() {} })
  const savedMutation = (input) => {
    const result = new MutationObserver(client, bookmarks.bookmarkMutationOptions(client, state.currentUser.id)).mutate(input).catch((error) => error)
    mutations.push(result)
    return result
  }
  return {
    client, state, requests, notifications, hookCalls, localCalls, bookmarks, domain, render, click, savedMutation,
    settle: () => Promise.all(mutations),
    dispose() { observations.forEach((observer) => observer.destroy()); client.clear() },
  }
}

test('chỉ quản trị viên có phiên hoạt động mới thấy nút gỡ nội dung dù tài khoản mẫu là thành viên', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  const render = () => h.domain.AdminRemoveButton({ targetType: 'article', targetId: 'article-a' })
  const tag = () => h.domain.TagChip({ tag: { id: 'tag-a', name: 'Tim mạch' } })
  assert.equal(render(), null)
  assert.equal(tag().props.to, '/tags?tag=tag-a')
  h.state.currentUser = { id: 'admin', role: 'ADMIN', status: 'ACTIVE' }
  assert.ok(render())
  assert.equal(tag().type, 'span')
  h.state.isAuthenticated = false
  assert.equal(render(), null)
  h.state.isAuthenticated = true
  h.state.currentUser.status = 'SUSPENDED'
  assert.equal(render(), null)
})

test('bỏ lưu từ trang Đã lưu thay đổi nút feed dù prop trong cache vẫn true', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  h.client.setQueryData(h.bookmarks.bookmarkKeys.list('member-a'), pages([bookmark]))
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], true)
  await h.savedMutation({ ...target, bookmarked: false })
  const button = h.render({ bookmarked: true })
  assert.equal(button.props['aria-pressed'], false)
  assert.equal(button.props['aria-label'], 'Lưu')
  h.click(button)
  await h.settle()
  assert.equal(h.requests.length, 2)
  assert.equal(h.requests[1].data.bookmarked, true)
  assert.equal(h.render({ bookmarked: false }).props['aria-pressed'], true)
  assert.equal(h.client.getQueryState(h.bookmarks.bookmarkKeys.list('member-a')).isInvalidated, true)
})

test('feed dùng mutation chung: trạng thái pending chặn gửi lặp và lỗi khôi phục Đã lưu', async (t) => {
  const request = deferred()
  const h = await harness(() => request.promise)
  t.after(h.dispose)
  h.client.setQueryData(h.bookmarks.bookmarkKeys.list('member-a'), pages([bookmark]))
  h.click(h.render({ bookmarked: true }))
  await until(() => h.requests.length === 1)
  const pending = h.render({ bookmarked: true })
  assert.equal(pending.props['aria-pressed'], false)
  assert.equal(pending.props.disabled, true)
  h.click(pending)
  await tick()
  assert.equal(h.requests.length, 1)
  assert.equal(h.client.getQueryData(h.bookmarks.bookmarkKeys.list('member-a')).pages[0].items.length, 0)
  request.reject(new Error('Dịch vụ đang gián đoạn.'))
  await h.settle()
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], true)
  assert.equal(h.client.getQueryData(h.bookmarks.bookmarkKeys.list('member-a')).pages[0].items.length, 1)
  assert.equal(h.notifications.at(-1)[0], 'error')
})

test('bookmark cập nhật các cache nội dung và nhận trạng thái mới khi hồ sơ bác sĩ tải lại', async (t) => {
  let failNext = false
  const h = await harness((config) => {
    if (failNext) throw new Error('Không thể lưu lúc này.')
    return { ...config.data, bookmarkedAt: bookmark.bookmarkedAt }
  })
  t.after(h.dispose)
  const content = { id: target.targetId, bookmarked: false }
  const detailKey = ['article', target.targetId]
  const articleKey = ['articles', { size: 20 }]
  const tagKey = ['tag-contents', 'tag-a']
  const doctorKey = ['doctor-articles', 'member-a', 'doctor-a']
  const otherViewerKey = ['doctor-articles', 'member-b', 'doctor-a']
  h.client.setQueryData(detailKey, content)
  for (const key of [articleKey, doctorKey, otherViewerKey]) h.client.setQueryData(key, pages([content]))
  h.client.setQueryData(tagKey, pages([{ ...content, contentType: 'ARTICLE' }]))
  h.click(h.render({ bookmarked: false }))
  await h.settle()
  assert.equal(h.client.getQueryData(detailKey).bookmarked, true)
  for (const key of [articleKey, tagKey, doctorKey]) {
    assert.equal(h.client.getQueryData(key).pages[0].items[0].bookmarked, true)
    assert.equal(h.client.getQueryState(key).isInvalidated, true)
  }
  assert.equal(h.client.getQueryData(otherViewerKey).pages[0].items[0].bookmarked, false)
  assert.equal(h.client.getQueryState(otherViewerKey).isInvalidated, false)
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], true)

  for (const key of [detailKey, articleKey, tagKey, doctorKey]) {
    h.client.setQueryData(key, h.client.getQueryData(key), { updatedAt: 1 })
  }
  h.client.setQueryData(h.bookmarks.bookmarkKeys.status('member-a', target), true, { updatedAt: 2 })
  const remote = new QueryObserver(h.client, { queryKey: doctorKey, queryFn: async () => pages([{ ...content, bookmarked: false }]) })
  t.after(() => remote.destroy())
  await remote.refetch()
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], false)
  assert.equal(h.client.getQueryData(h.bookmarks.bookmarkKeys.status('member-a', target)), true)

  await h.savedMutation({ ...target, targetId: 'article-other', bookmarked: true })
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], false)
  failNext = true
  h.click(h.render({ bookmarked: true }))
  await h.settle()
  assert.equal(h.requests.at(-1).data.bookmarked, true)
  assert.equal(h.render({ bookmarked: true }).props['aria-pressed'], false)
  assert.equal(h.client.getQueryData(detailKey).bookmarked, false)
})

test('phản hồi nội dung khởi chạy trước mutation không ghi đè trạng thái bookmark lạc quan', async (t) => {
  const oldContent = deferred()
  const mutation = deferred()
  const h = await harness(() => mutation.promise)
  t.after(h.dispose)
  const articleKey = ['articles', { size: 20 }]
  const content = { id: target.targetId, bookmarked: false }
  h.client.setQueryData(articleKey, pages([content]))
  let oldSignal
  const remote = new QueryObserver(h.client, { queryKey: articleKey, queryFn: ({ signal }) => { oldSignal = signal; return oldContent.promise } })
  t.after(() => remote.destroy())
  const oldFetch = remote.refetch()
  await until(() => !!oldSignal)
  h.click(h.render({ bookmarked: false }))
  await until(() => h.requests.length === 1)
  assert.equal(oldSignal.aborted, true)
  oldContent.resolve(pages([content]))
  await oldFetch
  await tick()
  assert.equal(h.client.getQueryData(articleKey).pages[0].items[0].bookmarked, true)
  assert.equal(h.render({ bookmarked: false }).props['aria-pressed'], true)
  mutation.resolve({ ...target, bookmarked: true, bookmarkedAt: bookmark.bookmarkedAt })
  await h.settle()
  assert.equal(h.render({ bookmarked: false }).props['aria-pressed'], true)
})

test('phản hồi bookmark cũ không đổi trạng thái hay thông báo của tài khoản tiếp theo', async (t) => {
  const request = deferred()
  const h = await harness(() => request.promise)
  t.after(h.dispose)
  h.click(h.render({ bookmarked: false }))
  await until(() => h.requests.length === 1)
  h.state.currentUser = { id: 'member-b', role: 'NORMAL_USER', status: 'ACTIVE' }
  request.resolve({ ...target, bookmarked: true, bookmarkedAt: bookmark.bookmarkedAt })
  await h.settle()
  assert.equal(h.render({ bookmarked: false }).props['aria-pressed'], false)
  assert.equal(h.notifications.length, 0)
  assert.equal(h.client.getQueryData(h.bookmarks.bookmarkKeys.status('member-b', target)), undefined)
})

test('nút prototype không gắn hook API hoặc gửi ID mẫu lên backend', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  h.click(h.render({ targetType: undefined, postId: 'mock-question' }))
  await h.settle()
  assert.deepEqual(h.localCalls, ['mock-question'])
  assert.equal(h.hookCalls.length, 0)
  assert.equal(h.requests.length, 0)
})

test('nút API bỏ qua tài khoản prototype khi phiên thật không có quyền tương tác', async (t) => {
  const h = await harness()
  t.after(h.dispose)
  for (const viewer of [null, { id: 'admin', role: 'ADMIN', status: 'ACTIVE' }, { id: 'suspended', role: 'NORMAL_USER', status: 'SUSPENDED' }]) {
    h.state.currentUser = viewer
    h.state.isAuthenticated = !!viewer
    assert.equal(h.render({ bookmarked: false }), null)
  }
  assert.equal(h.requests.length, 0)
})

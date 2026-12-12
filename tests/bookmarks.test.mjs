import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import * as query from '@tanstack/react-query'
import * as jsx from 'react/jsx-runtime'
import { createElement, useCallback, useSyncExternalStore } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

const hookSource = stripTypeScriptTypes(await readFile(new URL('../src/hooks/use-bookmarks.ts', import.meta.url), 'utf8'))
const apiSource = stripTypeScriptTypes(await readFile(new URL('../src/api/bookmarks.ts', import.meta.url), 'utf8'))
const { code: pageSource } = await transformWithOxc(await readFile(new URL('../src/pages/saved.tsx', import.meta.url), 'utf8'), 'saved.tsx', { jsx: { runtime: 'automatic' } })
const settle = () => new Promise((resolve) => setImmediate(resolve))
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
async function until(predicate) {
  for (let i = 0; i < 25 && !predicate(); i++) await settle()
  assert.ok(predicate(), 'The expected asynchronous state was not reached')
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

function item(targetId, offset = 0, targetType = 'ARTICLE') {
  return { targetType, targetId, contentAvailable: true, title: `Nội dung ${targetId}`, author: null, bookmarkedAt: new Date(Date.UTC(2026, 11, 6, 12, 0, -offset)).toISOString() }
}
function pages(items) {
  return { pages: [{ items, size: 20, hasMore: false, nextCursor: null }], pageParams: [null] }
}
async function harness(transport) {
  const client = new query.QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } })
  const state = { currentUser: { id: 'member-a', status: 'ACTIVE', role: 'NORMAL_USER' }, isAuthenticated: true }
  const calls = [], notifications = [], invalidations = []
  const useAuthStore = (select) => select(state)
  useAuthStore.getState = () => state
  const api = {
    list: async (...args) => { calls.push({ method: 'GET', args }); return pages([]).pages[0] },
    set: async (input) => { calls.push({ method: 'PUT', input }); return transport ? transport(input) : { ...input, bookmarkedAt: null } },
  }
  const module = await loadModule(hookSource, {
    react: { useCallback, useSyncExternalStore },
    '@tanstack/react-query': query,
    '../api/bookmarks': { bookmarksApi: api },
    '../components/ui': { toast: { success: (message) => notifications.push({ kind: 'success', message }), error: (message) => notifications.push({ kind: 'error', message }) } },
    '../store/auth': { useAuthStore },
  })
  const invalidate = client.invalidateQueries.bind(client)
  client.invalidateQueries = (filters) => { invalidations.push(filters.queryKey); return invalidate(filters) }
  const keys = module.bookmarkKeys
  const list = () => client.getQueryData(keys.list('member-a')).pages.flatMap((page) => page.items).map((entry) => entry.targetId)
  const mutate = (input) => new query.MutationObserver(client, module.bookmarkMutationOptions(client, 'member-a')).mutate(input)
  return { client, state, calls, notifications, invalidations, module, keys, list, mutate }
}

test('bookmark API preserves opaque cursors and sends an explicit desired bookmark state', async () => {
  const requests = []
  const api = await loadModule(apiSource, { './client': { apiRequest: async (config) => { requests.push(config); return {} } } })
  const controller = new AbortController()
  await api.bookmarksApi.list('opaque+/=cursor', controller.signal)
  await api.bookmarksApi.set({ targetType: 'QUESTION', targetId: 'question-1', bookmarked: false })
  assert.equal(requests[0].url, '/bookmarks')
  assert.equal(requests[0].params.size, 20)
  assert.equal(requests[0].params.cursor, 'opaque+/=cursor')
  assert.equal(requests[0].signal, controller.signal)
  assert.equal(requests[1].method, 'PUT')
  assert.equal(requests[1].data.bookmarked, false)
  assert.equal(requests[1].data.targetType, 'QUESTION')
})

test('bookmark pagination stops at hasMore=false and isolates each signed-in member', async () => {
  const h = await harness()
  const options = h.module.bookmarkQueryOptions('member-a')
  const signal = new AbortController().signal
  await options.queryFn({ pageParam: 'server-cursor', signal })
  assert.equal(h.calls[0].args[0], 'server-cursor')
  assert.equal(h.calls[0].args[1], signal)
  assert.equal(options.getNextPageParam({ hasMore: false, nextCursor: 'stale' }), undefined)
  assert.equal(options.getNextPageParam({ hasMore: true, nextCursor: 'opaque' }), 'opaque')
  assert.notDeepEqual(h.keys.list('member-a'), h.keys.list('member-b'))
  assert.equal(h.client.getQueryData(h.keys.list('member-b')), undefined)
})

test('removing a bookmark updates the list before the server responds and rolls back on failure', async () => {
  const request = deferred()
  const h = await harness(() => request.promise)
  h.client.setQueryData(h.keys.list('member-a'), pages([item('a')]))
  const result = h.mutate({ targetType: 'ARTICLE', targetId: 'a', bookmarked: false }).then(() => null, (error) => error)
  await until(() => h.calls.length === 1)
  assert.deepEqual(h.list(), [])
  assert.equal(h.notifications.length, 0)
  request.reject(new Error('Không thể bỏ lưu lúc này.'))
  assert.equal((await result).message, 'Không thể bỏ lưu lúc này.')
  assert.deepEqual(h.list(), ['a'])
  assert.equal(h.notifications[0].kind, 'error')
  assert.equal(h.client.getQueryData(h.keys.status('member-a', { targetType: 'ARTICLE', targetId: 'a' })), true)
})

test('one failed removal does not restore a different bookmark removed concurrently', async () => {
  const requests = { a: deferred(), b: deferred() }
  const h = await harness((input) => requests[input.targetId].promise)
  h.client.setQueryData(h.keys.list('member-a'), pages([item('a'), item('b', 1), item('c', 2)]))
  const a = h.mutate({ targetType: 'ARTICLE', targetId: 'a', bookmarked: false })
  const b = h.mutate({ targetType: 'ARTICLE', targetId: 'b', bookmarked: false }).then(() => null, (error) => error)
  await until(() => h.calls.length === 2)
  assert.deepEqual(h.list(), ['c'])
  requests.a.resolve({ targetType: 'ARTICLE', targetId: 'a', bookmarked: false, bookmarkedAt: null })
  await a
  assert.equal(h.invalidations.length, 0)
  requests.b.reject(new Error('Dịch vụ tạm thời gián đoạn.'))
  await b
  assert.deepEqual(h.list(), ['b', 'c'])
  assert.equal(h.invalidations.filter((key) => key[0] === 'bookmarks').length, 1)
  assert.equal(h.notifications.filter((entry) => entry.kind === 'success').length, 1)
})

test('late bookmark responses cannot alter a subsequent member session', async () => {
  const request = deferred()
  const h = await harness(() => request.promise)
  h.client.setQueryData(h.keys.list('member-a'), pages([item('a')]))
  const result = h.mutate({ targetType: 'ARTICLE', targetId: 'a', bookmarked: false }).then(() => null, (error) => error)
  await until(() => h.calls.length === 1)
  h.state.currentUser = { id: 'member-b', status: 'ACTIVE', role: 'NORMAL_USER' }
  h.client.setQueryData(h.keys.list('member-b'), pages([item('private-b')]))
  request.reject(new Error('Service unavailable'))
  await result
  assert.deepEqual(h.client.getQueryData(h.keys.list('member-b')).pages[0].items.map((entry) => entry.targetId), ['private-b'])
  assert.equal(h.notifications.length, 0)
  assert.equal(h.invalidations.length, 0)
})

async function renderPage(bookmarks) {
  const component = (tag) => ({ children }) => createElement(tag, null, children)
  const module = await loadModule(pageSource, {
    'react/jsx-runtime': jsx,
    'lucide-react': Object.fromEntries(['BookOpen', 'BookmarkX', 'MessageCircleQuestion', 'ShieldCheck'].map((name) => [name, () => createElement('span', null, name)])),
    'react-router': { Link: ({ to, children }) => createElement('a', { href: to }, children) },
    '../components/ui': {
      Avatar: () => null, Badge: component('span'), Breadcrumb: () => null, Button: component('button'), Card: component('div'),
      EmptyState: ({ title }) => createElement('p', null, title), ErrorBanner: ({ message }) => createElement('p', { role: 'alert' }, message), SkeletonList: () => createElement('p', null, 'Đang tải'),
    },
    '../hooks/use-bookmarks': { useBookmarks: () => bookmarks, useBookmarkMutation: () => ({ mutate() {} }), useBookmarkStatus: () => ({ pending: false }) },
    '../lib/utils': { timeAgo: () => 'Vừa xong' },
  })
  return renderToStaticMarkup(createElement(module.SavedPage))
}

test('deleted bookmark tombstones never expose the original title, author, or content link', async () => {
  const html = await renderPage({ data: pages([{ ...item('deleted-1'), contentAvailable: false, title: 'PRIVATE ORIGINAL TITLE', author: { username: 'private-person', displayName: 'PRIVATE AUTHOR', verifiedDoctor: true } }]) })
  assert.match(html, /Nội dung đã bị xoá/)
  assert.match(html, /Bỏ lưu/)
  assert.doesNotMatch(html, /PRIVATE|private-person|\/articles\/deleted-1/)
})

test('saved collection keeps loading, fetch failure, and empty states distinct', async () => {
  assert.match(await renderPage({ isPending: true }), /Đang tải/)
  const failure = await renderPage({ isError: true, error: new Error('Không kết nối được máy chủ.') })
  assert.match(failure, /Không kết nối được máy chủ/)
  assert.doesNotMatch(failure, /Chưa lưu nội dung nào/)
  assert.match(await renderPage({ data: pages([]), hasNextPage: false }), /Chưa lưu nội dung nào/)
})

test('saved author badges follow verifiedDoctor from the API', async () => {
  const author = { username: 'sample-doctor', displayName: 'Bác sĩ mẫu', verifiedDoctor: false }
  const notVerified = await renderPage({ data: pages([{ ...item('a'), author }]) })
  assert.doesNotMatch(notVerified, /Bác sĩ đã xác minh/)
  const verified = await renderPage({ data: pages([{ ...item('a'), author: { ...author, verifiedDoctor: true } }]) })
  assert.match(verified, /Bác sĩ đã xác minh/)
})

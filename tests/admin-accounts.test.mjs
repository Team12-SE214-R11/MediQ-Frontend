import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

class HttpApiError extends Error {
  constructor(status) { super(String(status)); this.status = status }
}

async function load(path, dependencies = {}) {
  const context = createContext({})
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const mod = new SourceTextModule(stripTypeScriptTypes(source), { context })
  await mod.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, 'Unexpected dependency ' + specifier)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await mod.evaluate()
  return mod.namespace
}

const utils = await load('../src/lib/utils.ts')
async function harness(apiRequest, useAdminQuery = () => ({})) {
  const api = await load('../src/api/admin-accounts.ts', { './client': { apiRequest, HttpApiError }, '../lib/utils': utils })
  const hooks = await load('../src/hooks/use-admin-accounts.ts', {
    '../api/admin-accounts': api,
    '../lib/utils': utils,
    './use-admin': { useAdminQuery, useAdminMutation: (mutate, invalidate) => ({ mutate, invalidate }) },
  })
  return { api, hooks }
}

test('suspension keeps explicit indefinite duration, validates custom days and requires a reason', async () => {
  const requests = []
  const { hooks } = await harness((config) => requests.push(structuredClone(config)))
  const validate = hooks.validateSuspension
  for (const days of ['', '0', '-1', '1.5', '2e1', '366', 'indefinite']) assert.ok(validate(days, 'reason').daysError)
  for (const reason of ['   ', 'x'.repeat(1001)]) assert.ok(validate('7', reason).reasonError)
  assert.equal(validate('1', 'x'.repeat(1000)).data.days, 1)
  const suspend = hooks.useSuspendAccount()
  await suspend.mutate({ id: 'a', data: validate('365', '  reason ').data })
  await suspend.mutate({ id: 'b', data: validate(null, 'indefinite').data })
  await hooks.useUnsuspendAccount().mutate('a')
  assert.deepEqual(requests, [
    { method: 'POST', url: '/admin/accounts/a/suspend', data: { days: 365, reason: 'reason' } },
    { method: 'POST', url: '/admin/accounts/b/suspend', data: { days: null, reason: 'indefinite' } },
    { method: 'POST', url: '/admin/accounts/a/unsuspend' },
  ])
})

test('account search only requests candidate details for an explicit email lookup and excludes user input from URLs and keys', async () => {
  const signal = new AbortController().signal
  const calls = [], queries = []
  const { hooks } = await harness((config) => {
    assert.equal(config.signal, signal)
    calls.push({ url: config.url, params: config.params && { ...config.params } })
    return { email: 'match@example.org', suspensionReason: 'private' }
  }, (key, fn, enabled = true) => {
    if (enabled) queries.push({ key, fn })
    return { data: { a: 'match@example.org', b: 'other@example.org' } }
  })
  const accounts = [
    { id: 'a', role: 'NORMAL_USER', status: 'ACTIVE', username: 'anna', displayName: 'An' },
    { id: 'b', role: 'NORMAL_USER', status: 'ACTIVE', username: 'bob', displayName: 'Bảo' },
    { id: 'c', role: 'VERIFIED_DOCTOR', status: 'ACTIVE', username: 'cam', displayName: 'Cẩm' },
    { id: 'd', role: 'NORMAL_USER', status: 'SUSPENDED', username: 'dan', displayName: 'Đan' },
  ]
  const filter = (term, email = false) => hooks.useAccountFilter(accounts, term, 'NORMAL_USER', 'ACTIVE', email).rows
  assert.deepEqual(filter(' @ANNA '), [accounts[0]])
  assert.deepEqual(filter('BẢO'), [accounts[1]])
  assert.deepEqual(filter('', true), accounts.slice(0, 2))
  assert.equal(queries.length, 0)
  hooks.useAdminAccounts(3)
  assert.deepEqual(filter('MATCH@', true), [accounts[0]])
  assert.equal(queries.length, 2)
  assert.ok(!JSON.stringify(queries).toLowerCase().includes('match@'))
  await queries[0].fn(signal)
  assert.deepEqual({ ...await queries[1].fn(signal) }, { a: 'match@example.org', b: 'match@example.org' })
  assert.deepEqual(calls, [
    { url: '/admin/accounts', params: { page: 3, size: 20 } },
    { url: '/admin/accounts/a', params: undefined },
    { url: '/admin/accounts/b', params: undefined },
  ])
})

test('email batches honor cancellation, skip deleted accounts, and surface other errors', async () => {
  const controller = new AbortController()
  let calls = 0
  const { api } = await harness(async ({ url }) => {
    calls++
    if (url.endsWith('/gone')) throw new HttpApiError(404)
    if (url.endsWith('/denied')) throw new HttpApiError(403)
    if (url.endsWith('/cancel')) controller.abort()
    return { email: 'match@example.org' }
  })
  const { signal } = controller
  assert.deepEqual({ ...await api.getAccountEmails(['gone', 'a'], signal) }, { a: 'match@example.org' })
  await assert.rejects(api.getAccountEmails(['denied'], signal), { status: 403 })
  calls = 0
  await assert.rejects(api.getAccountEmails(['a', 'b', 'c', 'cancel', 'e', 'f'], signal), { name: 'AbortError' })
  assert.equal(calls, 4)
})

test('tag create and delete refresh selectors, search and related content', async () => {
  const requests = []
  const { hooks } = await harness((config) => requests.push(structuredClone(config)))
  const create = hooks.useCreateTag(), remove = hooks.useDeleteTag()
  await create.mutate({ name: 'Tim mạch' })
  await remove.mutate('tag-id')
  assert.deepEqual(requests, [
    { method: 'POST', url: '/admin/tags', data: { name: 'Tim mạch' } },
    { method: 'DELETE', url: '/admin/tags/tag-id' },
  ])
  for (const action of [create, remove]) {
    for (const key of ['tags', 'global-search', 'tag-contents']) assert.ok(action.invalidate.some(([group]) => group === key))
  }
})

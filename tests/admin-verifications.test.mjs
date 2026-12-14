import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'

const source = stripTypeScriptTypes(await readFile(new URL('../src/api/admin-verifications.ts', import.meta.url), 'utf8'))
const origin = 'https://app.mediq.test'
const signal = new AbortController().signal

async function fixture() {
  const requests = []
  const dependencies = {
    './client': { apiRequest: async (request) => {
      requests.push(request)
      return request.responseType === 'blob' ? new Blob(['image']) : {}
    } },
    '../lib/utils': { LIMITS: { reason: 1000, pageSize: 20 } },
  }
  const context = createContext({ URL, window: { location: { origin } } })
  const module = new SourceTextModule(source, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value)
    }, { context })
  })
  await module.evaluate()
  return { ...module.namespace, requests }
}

test('admin queue filters and applicant history use the server page and account ID', async () => {
  const { verificationAdminApi: api, requests } = await fixture()
  const filters = { status: 'PENDING', type: 'RESUBMISSION', page: 2, size: 20 }
  await api.list(filters, signal)
  await api.detail('request-id', signal)
  await api.history('account-id', 3, signal)
  assert.deepEqual(requests.map((r) => r.url), [
    '/admin/verification-requests', '/admin/verification-requests/request-id', '/verification-requests/history',
  ])
  assert.deepEqual(requests[0].params, filters)
  assert.deepEqual({ ...requests[2].params }, { accountId: 'account-id', page: 3, size: 20 })
  assert.ok(requests.every((r) => r.method === 'GET' && r.signal === signal))
})

test('approve and reopen have no body, reject and revoke require a trimmed reason of 1 to 1000 characters', async () => {
  const { verificationAdminApi: api, requests } = await fixture()
  for (const action of ['approve', 'reopen']) {
    await api.review('request-id', { action })
    const request = requests.pop()
    assert.equal(request.method, 'POST')
    assert.equal(request.url, `/admin/verification-requests/request-id/${action}`)
    assert.ok(!('data' in request))
  }
  for (const action of ['reject', 'revoke']) {
    for (const reason of [' ', 'a'.repeat(1001)]) {
      await assert.rejects(async () => api.review('request-id', { action, reason }), /lý do/)
    }
    assert.equal(requests.length, 0)
    for (const reason of ['x', 'a'.repeat(1000)]) {
      await api.review('request-id', { action, reason: ` ${reason} ` })
      const request = requests.pop()
      assert.equal(request.method, 'POST')
      assert.equal(request.url, `/admin/verification-requests/request-id/${action}`)
      assert.deepEqual({ ...request.data }, { reason })
    }
  }
})

function certificate(downloadUrl) {
  return { downloadUrl, downloadUrlExpiresAt: new Date(Date.now() + 60_000).toISOString(), purgedAt: null }
}

test('only same-origin certificate URLs go through the authenticated client', async () => {
  const { certificateSource, requests } = await fixture()
  const remote = 'https://files.mediq.test/preview?signature=short'
  assert.equal(await certificateSource(certificate(remote), signal), remote)
  assert.equal(requests.length, 0)
  const src = await certificateSource(certificate('/private/file?signature=short'), signal)
  try {
    assert.match(src, /^blob:/)
    assert.equal(requests.length, 1)
    assert.deepEqual({ ...requests[0] }, {
      url: `${origin}/private/file?signature=short`, method: 'GET', baseURL: '', responseType: 'blob', signal,
    })
  } finally {
    URL.revokeObjectURL(src)
  }
})

test('purged, expired, unavailable or unsafe certificate URLs cannot be loaded', async () => {
  const { certificateSource, requests } = await fixture()
  const valid = certificate('/private/file')
  for (const file of [
    { ...valid, purgedAt: new Date().toISOString() }, { ...valid, downloadUrlExpiresAt: '2020-01-01T00:00:00Z' },
    { ...valid, downloadUrlExpiresAt: 'invalid' }, { ...valid, downloadUrlExpiresAt: null }, certificate(null),
    certificate('http://files.mediq.test/preview'), certificate('data:text/plain,a'), certificate('https://example@app.mediq.test/file'),
  ]) await assert.rejects(certificateSource(file, signal))
  assert.equal(requests.length, 0)
})

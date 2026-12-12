import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import axios, { AxiosError } from 'axios'
import { create } from 'zustand'

// Run: node --experimental-vm-modules --test tests/api-client-refresh.test.mjs
const source = stripTypeScriptTypes(await readFile(new URL('../src/lib/api-client.ts', import.meta.url), 'utf8'))
const authSource = stripTypeScriptTypes(await readFile(new URL('../src/store/auth.ts', import.meta.url), 'utf8'))

async function createClient(transport) {
  const profile = { id: 'user-1' }
  let remoteSessionClears = 0
  const requests = []
  const context = createContext({ Uint8Array })
  // Mỗi test dùng store thật riêng biệt để kiểm tra cả vòng đời marker, không sao chép logic store vào mock.
  const authModule = new SourceTextModule(authSource, { context })
  await authModule.link((specifier) => {
    assert.equal(specifier, 'zustand')
    return new SyntheticModule(['create'], function () { this.setExport('create', create) }, { context })
  })
  await authModule.evaluate()
  const store = authModule.namespace.useAuthStore
  store.setState({ accessToken: 'old-token', currentRole: 'NORMAL_USER', currentUser: profile, isAuthenticated: true, isInitializing: false })
  const dependencies = {
    axios: {
      default: { create(options) {
        const instance = axios.create(options)
        instance.defaults.adapter = async (config) => { requests.push(config); return transport(config) }
        return instance
      } },
      AxiosError,
    },
    '../store/auth': { useAuthStore: store },
    '../mock/store': { clearRemoteSession: () => { remoteSessionClears++ } },
  }
  const module = new SourceTextModule(source, { context, initializeImportMeta(meta) { meta.env = {} } })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  return { api: module.namespace.apiClient, store, get state() { return store.getState() }, profile, requests, remoteSessionClears: () => remoteSessionClears }
}

function response(config, status, data) {
  return { config, status, statusText: String(status), headers: {}, data }
}

function fail(config, status, body = { message: `HTTP ${status}`, code: 'REFRESH_FAILED' }) {
  throw new AxiosError(status ? `HTTP ${status}` : 'Network Error', status ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_NETWORK, config, undefined,
    status ? response(config, status, body) : undefined)
}

function assertSessionPreserved(client) {
  assert.equal(client.state.accessToken, 'old-token')
  assert.equal(client.state.currentUser, client.profile)
  assert.equal(client.state.isAuthenticated, true)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.remoteSessionClears(), 0)
}

for (const status of [401, 403]) {
  test(`refresh ${status} clears the session`, async () => {
    const client = await createClient((config) => fail(config, status))
    assert.equal(await client.api.refresh(), null)
    assert.equal(client.state.accessToken, null)
    assert.equal(client.state.currentUser, null)
    assert.equal(client.state.isAuthenticated, false)
    assert.equal(client.state.suspensionDetected, false)
    assert.equal(client.remoteSessionClears(), 1)
  })
}

for (const status of [0, 500, 503]) {
  test(`refresh ${status || 'network failure'} preserves the session and allows another attempt`, async () => {
    const client = await createClient((config) => fail(config, status))
    await assert.rejects(client.api.refresh(), (error) => error.status === status)
    assertSessionPreserved(client)
    await assert.rejects(client.api.refresh(), (error) => error.status === status)
    assert.equal(client.requests.length, 2)
    assertSessionPreserved(client)
  })
}

test('intercepted request propagates refresh server error instead of original 401', async () => {
  const client = await createClient((config) => fail(config, config.url === '/auth/refresh' ? 503 : 401))
  await assert.rejects(client.api.getMe(), (error) => error.status === 503)
  assertSessionPreserved(client)
  assert.deepEqual(client.requests.map((request) => request.url), ['/users/me', '/auth/refresh'])
})

test('concurrent expired-token requests share one refresh and retry with new token', async () => {
  let refreshes = 0
  const client = await createClient(async (config) => {
    if (config.url === '/auth/refresh') {
      refreshes++
      await new Promise((resolve) => setImmediate(resolve))
      return response(config, 200, { accessToken: 'new-token', role: 'NORMAL_USER' })
    }
    if (config.headers.Authorization === 'Bearer old-token') fail(config, 401)
    assert.equal(config.headers.Authorization, 'Bearer new-token')
    return response(config, 200, { id: 'user-1' })
  })
  const profiles = await Promise.all([client.api.getMe(), client.api.getMe(), client.api.getMe()])
  assert.equal(refreshes, 1)
  assert.equal(profiles.length, 3)
  assert.equal(client.state.accessToken, 'new-token')
  assert.equal(client.remoteSessionClears(), 0)
})

test('an exact 403 ACCOUNT_SUSPENDED clears credentials and preserves the suspension marker without refresh', async () => {
  const client = await createClient((config) => fail(config, 403, { code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.' }))
  await assert.rejects(client.api.getMe(), (error) => error.status === 403 && error.code === 'ACCOUNT_SUSPENDED')
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.currentRole, null)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.state.isAuthenticated, false)
  assert.equal(client.state.suspensionDetected, true)
  assert.equal(client.remoteSessionClears(), 1)
  assert.deepEqual(client.requests.map((request) => request.url), ['/users/me'])
})

test('a suspended login is remembered even without a pre-existing session or profile', async () => {
  const client = await createClient((config) => fail(config, 403, { code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.' }))
  client.state.clearSession()
  await assert.rejects(client.api.login('synthetic@example.com', 'synthetic-password'), (error) => error.code === 'ACCOUNT_SUSPENDED')
  assert.equal(client.state.suspensionDetected, true)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.state.accessToken, null)
  assert.deepEqual(client.requests.map((request) => request.url), ['/auth/login'])
})

for (const suspendedUntil of ['2026-12-10T06:30:00Z', null]) {
  test(`a suspended login keeps the server deadline (${suspendedUntil ?? 'indefinite'}) after credentials are cleared`, async () => {
    const client = await createClient((config) => fail(config, 403, {
      code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.', details: { suspendedUntil },
    }))
    client.state.clearSession()
    await assert.rejects(client.api.login('synthetic@example.com', 'synthetic-password'), (error) => error.details.suspendedUntil === suspendedUntil)
    assert.equal(client.state.suspendedUntil, suspendedUntil)
    assert.equal(client.state.suspensionDetected, true)
    assert.equal(client.state.currentUser, null)
    assert.equal(client.state.accessToken, null)
    client.state.clearSession()
    assert.equal(client.state.suspendedUntil, undefined)
  })
}

test('422 validation exposes the specific errors[0].code as error.code and keeps the field list', async () => {
  const client = await createClient((config) => fail(config, 422, {
    code: 'VALIDATION_FAILED', message: 'Dữ liệu không hợp lệ.',
    errors: [{ field: 'file', code: 'FILE_TOO_LARGE', message: 'Ảnh vượt quá giới hạn dung lượng.' }],
    details: { maxBytes: 10485760 },
  }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'FILE_TOO_LARGE'
    && error.errors[0].code === 'FILE_TOO_LARGE'
    && error.fieldError('file') === 'Ảnh vượt quá giới hạn dung lượng.'
    && error.details.maxBytes === 10485760)
  assertSessionPreserved(client)
})

test('a non-422 error keeps the top-level code even when errors[] is present', async () => {
  const client = await createClient((config) => fail(config, 409, {
    code: 'CONSENT_REQUIRED', message: 'Cần đồng ý lại.',
    errors: [{ field: 'x', code: 'OTHER', message: 'm' }], details: { consentVersion: 'v1.1' },
  }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'CONSENT_REQUIRED' && error.details.consentVersion === 'v1.1')
})

test('a generic 403 does not suspend the account or discard an otherwise valid session', async () => {
  const client = await createClient((config) => fail(config, 403, { code: 'FORBIDDEN', message: 'Không có quyền thực hiện.' }))
  await assert.rejects(client.api.getMe(), (error) => error.status === 403 && error.code === 'FORBIDDEN')
  assertSessionPreserved(client)
  assert.equal(client.requests.length, 1)
})

test('refresh 403 ACCOUNT_SUSPENDED keeps the marker after returning no refreshed token', async () => {
  const client = await createClient((config) => fail(config, 403, { code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.' }))
  assert.equal(await client.api.refresh(), null)
  assert.equal(client.state.suspensionDetected, true)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.remoteSessionClears(), 1)
  assert.deepEqual(client.requests.map((request) => request.url), ['/auth/refresh'])
})

test('an expired-token retry retains a suspension detected by its refresh request', async () => {
  const client = await createClient((config) => config.url === '/auth/refresh'
    ? fail(config, 403, { code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.' })
    : fail(config, 401, { code: 'TOKEN_EXPIRED', message: 'Phiên đã hết hạn.' }))
  await assert.rejects(client.api.getMe())
  assert.equal(client.state.suspensionDetected, true)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.isAuthenticated, false)
  assert.equal(client.remoteSessionClears(), 1)
  assert.deepEqual(client.requests.map((request) => request.url), ['/users/me', '/auth/refresh'])
})

test('401 TOKEN_REVOKED clears a normal session immediately without attempting refresh', async () => {
  const client = await createClient((config) => fail(config, 401, { code: 'TOKEN_REVOKED', message: 'Phiên đã bị thu hồi.' }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'TOKEN_REVOKED')
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.remoteSessionClears(), 1)
  assert.deepEqual(client.requests.map((request) => request.url), ['/users/me'])
})

test('the top-level suspension code takes precedence while field error details remain accessible', async () => {
  const client = await createClient((config) => fail(config, 403, {
    code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.',
    errors: [{ field: 'account', code: 'OTHER_DETAIL', message: 'Chi tiết của tài khoản.' }],
  }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'ACCOUNT_SUSPENDED' && error.fieldError('account') === 'Chi tiết của tài khoản.')
  assert.equal(client.state.suspensionDetected, true)
})

test('a nested suspension code cannot override a generic top-level 403 code', async () => {
  const client = await createClient((config) => fail(config, 403, {
    code: 'FORBIDDEN', message: 'Không có quyền thực hiện.',
    errors: [{ code: 'ACCOUNT_SUSPENDED', message: 'Thông tin chi tiết không quyết định trạng thái phiên.' }],
  }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'FORBIDDEN')
  assertSessionPreserved(client)
})

test('a nested expired-token code cannot override top-level TOKEN_REVOKED', async () => {
  const client = await createClient((config) => fail(config, 401, {
    code: 'TOKEN_REVOKED', message: 'Phiên đã bị thu hồi.',
    errors: [{ code: 'TOKEN_EXPIRED', message: 'Thông tin chi tiết.' }],
  }))
  await assert.rejects(client.api.getMe(), (error) => error.code === 'TOKEN_REVOKED')
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.requests.length, 1)
})

test('a failed ordinary login does not create a suspension marker', async () => {
  const client = await createClient((config) => fail(config, 401, { code: 'INVALID_CREDENTIALS', message: 'Thông tin đăng nhập không đúng.' }))
  client.state.clearSession()
  await assert.rejects(client.api.login('synthetic@example.com', 'synthetic-password'), (error) => error.code === 'INVALID_CREDENTIALS')
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.state.isAuthenticated, false)
  assert.equal(client.requests.length, 1)
})

test('a successful new login resets the previous suspension marker in the real auth store', async () => {
  const client = await createClient((config) => response(config, 200, { accessToken: 'fresh-login-token', role: 'NORMAL_USER' }))
  client.state.markSuspended('2026-12-10T06:30:00Z')
  assert.equal(client.state.suspensionDetected, true)
  const suspendedSessionVersion = client.state.sessionVersion
  await client.api.login('synthetic@example.com', 'synthetic-password')
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.state.suspendedUntil, undefined)
  assert.equal(client.state.accessToken, 'fresh-login-token')
  assert.equal(client.state.currentRole, 'NORMAL_USER')
  assert.equal(client.state.isAuthenticated, true)
  assert.equal(client.state.sessionVersion, suspendedSessionVersion + 1)
})

test('explicit session clearing removes a suspension marker in the real auth store', async () => {
  const client = await createClient(() => { throw new Error('No network request expected') })
  client.state.markSuspended()
  client.state.clearSession()
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.requests.length, 0)
})

test('a non-403 response cannot establish or preserve a suspension marker merely by its code', async () => {
  const client = await createClient((config) => fail(config, 401, { code: 'ACCOUNT_SUSPENDED', message: 'Phản hồi không khớp mã HTTP.' }))
  assert.equal(await client.api.refresh(), null)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.isAuthenticated, false)
})

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('logout while refresh is pending cannot resurrect the logged-out session', async () => {
  const started = deferred()
  const finish = deferred()
  const client = await createClient(async (config) => {
    if (config.url === '/auth/refresh') {
      started.resolve()
      await finish.promise
      return response(config, 200, { accessToken: 'stale-refresh-token', role: 'NORMAL_USER' })
    }
    assert.equal(config.url, '/auth/logout')
    return response(config, 204, undefined)
  })
  const pendingRefresh = client.api.refresh()
  await started.promise
  await client.api.logout()
  finish.resolve()
  assert.equal(await pendingRefresh, null)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.currentUser, null)
  assert.equal(client.state.isAuthenticated, false)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.remoteSessionClears(), 1)
})

test('a late refresh cannot clear a newer server suspension', async () => {
  const started = deferred()
  const finish = deferred()
  const client = await createClient(async (config) => {
    if (config.url === '/auth/refresh') {
      started.resolve()
      await finish.promise
      return response(config, 200, { accessToken: 'stale-refresh-token', role: 'NORMAL_USER' })
    }
    fail(config, 403, { code: 'ACCOUNT_SUSPENDED', message: 'Tài khoản đang bị tạm khoá.' })
  })
  const pendingRefresh = client.api.refresh()
  await started.promise
  await assert.rejects(client.api.getMe(), (error) => error.code === 'ACCOUNT_SUSPENDED')
  finish.resolve()
  assert.equal(await pendingRefresh, null)
  assert.equal(client.state.suspensionDetected, true)
  assert.equal(client.state.accessToken, null)
  assert.equal(client.state.isAuthenticated, false)
})

test('a late refresh cannot replace credentials from a newer successful login', async () => {
  const started = deferred()
  const finish = deferred()
  const client = await createClient(async (config) => {
    if (config.url === '/auth/refresh') {
      started.resolve()
      await finish.promise
      return response(config, 200, { accessToken: 'stale-refresh-token', role: 'NORMAL_USER' })
    }
    assert.equal(config.url, '/auth/login')
    return response(config, 200, { accessToken: 'new-login-token', role: 'VERIFIED_DOCTOR' })
  })
  const pendingRefresh = client.api.refresh()
  await started.promise
  await client.api.login('synthetic@example.com', 'synthetic-password')
  finish.resolve()
  assert.equal(await pendingRefresh, null)
  assert.equal(client.state.accessToken, 'new-login-token')
  assert.equal(client.state.currentRole, 'VERIFIED_DOCTOR')
  assert.equal(client.state.suspensionDetected, false)
})

for (const [status, code] of [[401, 'TOKEN_EXPIRED'], [401, 'TOKEN_REVOKED'], [403, 'FORBIDDEN'], [403, 'ACCOUNT_SUSPENDED']]) {
  test(`late refresh ${status} ${code} cannot clear or suspend a newer login`, async () => {
    const started = deferred()
    const finish = deferred()
    const client = await createClient(async (config) => {
      if (config.url === '/auth/refresh') {
        started.resolve()
        await finish.promise
        fail(config, status, { code, message: 'Phản hồi đến muộn của phiên cũ.' })
      }
      assert.equal(config.url, '/auth/login')
      return response(config, 200, { accessToken: 'new-login-token', role: 'VERIFIED_DOCTOR' })
    })
    const pendingRefresh = client.api.refresh()
    await started.promise
    await client.api.login('synthetic@example.com', 'synthetic-password')
    const newProfile = { id: 'user-2', role: 'VERIFIED_DOCTOR', status: 'ACTIVE' }
    client.state.setCurrentUser(newProfile)
    const rejected = assert.rejects(pendingRefresh, (error) => error.status === status && error.code === code)
    finish.resolve()
    await rejected
    assert.equal(client.state.accessToken, 'new-login-token')
    assert.equal(client.state.currentRole, 'VERIFIED_DOCTOR')
    assert.equal(client.state.currentUser, newProfile)
    assert.equal(client.state.isAuthenticated, true)
    assert.equal(client.state.suspensionDetected, false)
    assert.equal(client.remoteSessionClears(), 0)
    assert.deepEqual(client.requests.map((request) => request.url), ['/auth/refresh', '/auth/login'])
  })
}

for (const [status, code] of [[401, 'TOKEN_EXPIRED'], [401, 'TOKEN_REVOKED'], [403, 'ACCOUNT_SUSPENDED']]) {
  test(`late protected request ${status} ${code} cannot mutate a newer session`, async () => {
    const started = deferred()
    const finish = deferred()
    const client = await createClient(async (config) => {
      if (config.url === '/users/me') {
        started.resolve()
        await finish.promise
        fail(config, status, { code, message: 'Phản hồi đến muộn của phiên cũ.' })
      }
      assert.equal(config.url, '/auth/login')
      return response(config, 200, { accessToken: 'new-login-token', role: 'VERIFIED_DOCTOR' })
    })
    const pendingProfile = client.api.getMe()
    await started.promise
    await client.api.login('synthetic@example.com', 'synthetic-password')
    const newProfile = { id: 'user-2', role: 'VERIFIED_DOCTOR', status: 'ACTIVE' }
    client.state.setCurrentUser(newProfile)
    const rejected = assert.rejects(pendingProfile, (error) => error.status === status && error.code === code)
    finish.resolve()
    await rejected
    assert.equal(client.state.accessToken, 'new-login-token')
    assert.equal(client.state.currentRole, 'VERIFIED_DOCTOR')
    assert.equal(client.state.currentUser, newProfile)
    assert.equal(client.state.isAuthenticated, true)
    assert.equal(client.state.suspensionDetected, false)
    assert.equal(client.remoteSessionClears(), 0)
    assert.deepEqual(client.requests.map((request) => request.url), ['/users/me', '/auth/login'])
  })
}

test('a delayed expired-token response retries the rotated token without a second refresh or a new session epoch', async () => {
  const lateRequestStarted = deferred()
  const finishLateRequest = deferred()
  let expiredRequests = 0
  let refreshes = 0
  const client = await createClient(async (config) => {
    if (config.url === '/auth/refresh') {
      refreshes++
      return response(config, 200, { accessToken: 'rotated-token', role: 'NORMAL_USER' })
    }
    assert.equal(config.url, '/users/me')
    if (config.headers.Authorization === 'Bearer old-token') {
      expiredRequests++
      if (expiredRequests === 2) {
        lateRequestStarted.resolve()
        await finishLateRequest.promise
      }
      fail(config, 401, { code: 'TOKEN_EXPIRED', message: 'Token cũ đã hết hạn.' })
    }
    assert.equal(config.headers.Authorization, 'Bearer rotated-token')
    return response(config, 200, { id: 'user-1' })
  })
  const sessionVersion = client.state.sessionVersion
  const firstRequest = client.api.getMe()
  const lateRequest = client.api.getMe()
  await lateRequestStarted.promise
  let firstProfile
  try {
    firstProfile = await firstRequest
  } finally {
    finishLateRequest.resolve()
  }
  const lateProfile = await lateRequest
  assert.equal(firstProfile.id, 'user-1')
  assert.equal(lateProfile.id, 'user-1')
  assert.equal(refreshes, 1)
  assert.equal(client.state.accessToken, 'rotated-token')
  assert.equal(client.state.sessionVersion, sessionVersion)
  assert.equal(client.state.currentUser, client.profile)
  assert.equal(client.state.suspensionDetected, false)
  assert.equal(client.remoteSessionClears(), 0)
})

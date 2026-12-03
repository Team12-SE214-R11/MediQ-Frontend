import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import axios, { AxiosError } from 'axios'

// Run: node --experimental-vm-modules --test tests/api-client-refresh.test.mjs
const source = stripTypeScriptTypes(await readFile(new URL('../src/lib/api-client.ts', import.meta.url), 'utf8'))

async function createClient(transport) {
  const profile = { id: 'user-1' }
  const state = {
    accessToken: 'old-token', currentRole: 'NORMAL_USER', currentUser: profile, isAuthenticated: true,
    setAccessToken(token, role) { this.accessToken = token; this.currentRole = role; this.isAuthenticated = !!token },
    clearSession() { this.accessToken = null; this.currentRole = null; this.currentUser = null; this.isAuthenticated = false },
  }
  let remoteSessionClears = 0
  const requests = []
  const context = createContext({ Uint8Array })
  const dependencies = {
    axios: {
      default: { create(options) {
        const instance = axios.create(options)
        instance.defaults.adapter = async (config) => { requests.push(config); return transport(config) }
        return instance
      } },
      AxiosError,
    },
    '../store/auth': { useAuthStore: { getState: () => state } },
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
  return { api: module.namespace.apiClient, state, profile, requests, remoteSessionClears: () => remoteSessionClears }
}

function response(config, status, data) {
  return { config, status, statusText: String(status), headers: {}, data }
}

function fail(config, status) {
  throw new AxiosError(status ? `HTTP ${status}` : 'Network Error', status ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_NETWORK, config, undefined,
    status ? response(config, status, { message: `HTTP ${status}`, code: 'REFRESH_FAILED' }) : undefined)
}

function assertSessionPreserved(client) {
  assert.equal(client.state.accessToken, 'old-token')
  assert.equal(client.state.currentUser, client.profile)
  assert.equal(client.state.isAuthenticated, true)
  assert.equal(client.remoteSessionClears(), 0)
}

for (const status of [401, 403]) {
  test(`refresh ${status} clears the session`, async () => {
    const client = await createClient((config) => fail(config, status))
    assert.equal(await client.api.refresh(), null)
    assert.equal(client.state.accessToken, null)
    assert.equal(client.state.currentUser, null)
    assert.equal(client.state.isAuthenticated, false)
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

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { create } from 'zustand'
import { transformWithOxc } from 'vite'

const [bootstrapSource, authSource, sessionSource] = await Promise.all([
  readFile(new URL('../src/app/SessionBootstrap.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/store/auth.ts', import.meta.url), 'utf8').then(stripTypeScriptTypes),
  readFile(new URL('../src/app/session.ts', import.meta.url), 'utf8').then(stripTypeScriptTypes),
])
const { code } = await transformWithOxc(bootstrapSource, 'SessionBootstrap.tsx', { jsx: { runtime: 'automatic' } })
const profileOne = { id: 'user-one', fullName: 'First account', status: 'ACTIVE', verifiedDoctor: false }
const profileTwo = { id: 'user-two', fullName: 'Second account', status: 'ACTIVE', verifiedDoctor: true }
const userOne = { ...profileOne, role: 'NORMAL_USER' }
const userTwo = { ...profileTwo, role: 'VERIFIED_DOCTOR' }
const children = { type: 'protected-content' }

class HttpApiError extends Error {
  constructor(status, code = 'UNAUTHORIZED') {
    super(`HTTP ${status}`)
    this.status = status
    this.code = code
  }
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((accept, refuse) => { resolve = accept; reject = refuse })
  return { promise, resolve, reject }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

function authIdentity(state) {
  return {
    accessToken: state.accessToken,
    currentRole: state.currentRole,
    currentUser: state.currentUser,
    isAuthenticated: state.isAuthenticated,
    suspensionDetected: state.suspensionDetected,
    sessionVersion: state.sessionVersion,
  }
}

async function createBootstrap({ initialState = {}, refresh = async () => 'old-token', getMe = async () => profileOne, getAdminMe = async () => profileOne } = {}) {
  const context = createContext({})
  const authModule = new SourceTextModule(authSource, { context })
  await authModule.link((specifier) => {
    assert.equal(specifier, 'zustand')
    return new SyntheticModule(['create'], function () { this.setExport('create', create) }, { context })
  })
  await authModule.evaluate()
  const store = authModule.namespace.useAuthStore
  store.setState({ accessToken: 'old-token', currentRole: 'NORMAL_USER', currentUser: userOne, isAuthenticated: true, ...initialState })
  const writes = []
  store.subscribe((state) => writes.push(state))
  // Dùng store và helper phiên thật; chỉ thay React effects và ranh giới mạng.
  const useAuthStore = Object.assign((selector) => selector(store.getState()), { getState: store.getState })
  const slots = []
  let hookCursor = 0
  let clears = 0
  let profileRequests = 0
  const queryEvents = []
  const queryClient = {
    cancelQueries: () => { queryEvents.push('cancel'); return Promise.resolve() },
    clear: () => queryEvents.push('clear'),
    invalidateQueries: ({ predicate }) => {
      const hit = (key) => predicate({ queryKey: [key] })
      queryEvents.push(['verification', 'doctor-profile', 'public-profile', 'doctor-articles'].every(hit) && !['feed', 'questions', 'articles'].some(hit) ? 'invalidate' : 'bad-filter')
      return Promise.resolve()
    },
  }
  const apiClient = {
    refresh,
    getMe: () => { profileRequests++; return getMe() },
    getAdminMe: () => { profileRequests++; return getAdminMe() },
  }
  const dependencies = {
    react: {
      useRef(initialValue) {
        const index = hookCursor++
        slots[index] ??= { kind: 'ref', current: initialValue }
        return slots[index]
      },
      useEffect(callback, dependencies) {
        const index = hookCursor++
        const previous = slots[index]
        const pending = !previous || dependencies.some((value, position) => !Object.is(value, previous.dependencies[position]))
        slots[index] = { kind: 'effect', callback, dependencies: [...dependencies], cleanup: previous?.cleanup, pending }
      },
    },
    '@tanstack/react-query': { useQueryClient: () => queryClient },
    '../store/auth': { useAuthStore },
    '../lib/api-client': {
      apiClient,
      HttpApiError,
      sessionRole: { get: () => store.getState().currentRole },
      sessionToken: { clear: () => { clears++; store.getState().clearSession() } },
    },
  }
  const sessionModule = new SourceTextModule(sessionSource, { context })
  const module = new SourceTextModule(code, { context })
  const modules = new Map()
  await module.link((specifier) => {
    if (specifier === './session') return sessionModule
    const exports = dependencies[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    if (!modules.has(specifier)) modules.set(specifier, new SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context }))
    return modules.get(specifier)
  })
  await module.evaluate()
  function render() {
    hookCursor = 0
    return module.namespace.SessionBootstrap({ children })
  }
  function flushEffects() {
    for (const slot of slots) {
      if (slot.kind !== 'effect' || !slot.pending) continue
      slot.cleanup?.()
      slot.pending = false
      slot.cleanup = slot.callback()
    }
  }
  function dispose() {
    for (const slot of slots) {
      if (slot.kind !== 'effect') continue
      slot.cleanup?.()
      slot.cleanup = undefined
    }
  }
  return {
    store, writes, queryEvents,
    get state() { return store.getState() },
    get clears() { return clears },
    get profileRequests() { return profileRequests },
    render, flushEffects, dispose,
    mount() { const result = render(); flushEffects(); return result },
    replayEffects() {
      dispose()
      for (const slot of slots) if (slot.kind === 'effect') slot.cleanup = slot.callback()
    },
  }
}

function login(bootstrap, user = userTwo) {
  bootstrap.state.setAccessToken('new-login-token', user.role)
  bootstrap.state.setCurrentUser(user)
}

test('bootstrap applies the real session helper and passes its children through', async () => {
  const bootstrap = await createBootstrap({ getMe: async () => ({ ...profileOne, verifiedDoctor: true }) })
  assert.equal(bootstrap.mount(), children)
  await settle()
  assert.equal(bootstrap.state.currentUser.id, profileOne.id)
  assert.equal(bootstrap.state.currentUser.role, 'NORMAL_USER')
  assert.equal(bootstrap.state.isInitializing, false)
})

test('a late profile success after logout cannot restore the old session', async () => {
  const profile = deferred()
  const bootstrap = await createBootstrap({ getMe: () => profile.promise })
  bootstrap.mount()
  await settle()
  assert.equal(bootstrap.profileRequests, 1)
  bootstrap.state.clearSession()
  const loggedOut = authIdentity(bootstrap.state)
  profile.resolve(profileOne)
  await settle()
  assert.deepEqual(authIdentity(bootstrap.state), loggedOut)
  assert.equal(bootstrap.state.isInitializing, false)
})

for (const status of [401, 403]) {
  test(`a late profile ${status} after logout cannot clear the session again`, async () => {
    const profile = deferred()
    const bootstrap = await createBootstrap({ getMe: () => profile.promise })
    bootstrap.mount()
    await settle()
    bootstrap.state.clearSession()
    const loggedOut = authIdentity(bootstrap.state)
    profile.reject(new HttpApiError(status))
    await settle()
    assert.deepEqual(authIdentity(bootstrap.state), loggedOut)
    assert.equal(bootstrap.clears, 0)
  })
}

test('a late profile success cannot overwrite a newer login', async () => {
  const profile = deferred()
  const bootstrap = await createBootstrap({ getMe: () => profile.promise })
  bootstrap.mount()
  await settle()
  login(bootstrap)
  const newSession = authIdentity(bootstrap.state)
  profile.resolve(profileOne)
  await settle()
  assert.deepEqual(authIdentity(bootstrap.state), newSession)
})

for (const status of [401, 403]) {
  test(`a late profile ${status} cannot clear a newer login`, async () => {
    const profile = deferred()
    const bootstrap = await createBootstrap({ getMe: () => profile.promise })
    bootstrap.mount()
    await settle()
    login(bootstrap)
    const newSession = authIdentity(bootstrap.state)
    profile.reject(new HttpApiError(status))
    await settle()
    assert.deepEqual(authIdentity(bootstrap.state), newSession)
    assert.equal(bootstrap.clears, 0)
  })
}

test('a disposed effect makes no session writes when its profile resolves', async () => {
  const profile = deferred()
  const bootstrap = await createBootstrap({ getMe: () => profile.promise })
  bootstrap.mount()
  await settle()
  bootstrap.dispose()
  const writesBefore = bootstrap.writes.length
  profile.resolve(profileOne)
  await settle()
  assert.equal(bootstrap.writes.length, writesBefore)
  assert.equal(bootstrap.state.isInitializing, true)
})

for (const status of [401, 403]) {
  test(`a disposed effect makes no session writes when its profile rejects with ${status}`, async () => {
    const profile = deferred()
    const bootstrap = await createBootstrap({ getMe: () => profile.promise })
    bootstrap.mount()
    await settle()
    bootstrap.dispose()
    const writesBefore = bootstrap.writes.length
    profile.reject(new HttpApiError(status))
    await settle()
    assert.equal(bootstrap.writes.length, writesBefore)
    assert.equal(bootstrap.state.isInitializing, true)
    assert.equal(bootstrap.clears, 0)
  })
}

for (const staleOutcome of ['success', '401']) {
  test(`StrictMode replay completes its active effect and ignores a disposed ${staleOutcome}`, async () => {
    const previousProfile = deferred()
    const activeProfile = deferred()
    let request = 0
    const bootstrap = await createBootstrap({ getMe: () => (++request === 1 ? previousProfile.promise : activeProfile.promise) })
    bootstrap.mount()
    await settle()
    bootstrap.replayEffects()
    await settle()
    assert.equal(bootstrap.profileRequests, 2)
    activeProfile.resolve({ ...profileOne, fullName: 'Current profile' })
    await settle()
    assert.equal(bootstrap.state.currentUser.fullName, 'Current profile')
    assert.equal(bootstrap.state.isInitializing, false)
    const writesBefore = bootstrap.writes.length
    if (staleOutcome === 'success') previousProfile.resolve(profileOne)
    else previousProfile.reject(new HttpApiError(401))
    await settle()
    assert.equal(bootstrap.writes.length, writesBefore)
    assert.equal(bootstrap.state.currentUser.fullName, 'Current profile')
    assert.equal(bootstrap.clears, 0)
  })
}

test('switching accounts cancels pending queries and clears private query cache', async () => {
  const bootstrap = await createBootstrap()
  bootstrap.mount()
  await settle()
  login(bootstrap)
  bootstrap.render()
  bootstrap.flushEffects()
  assert.deepEqual(bootstrap.queryEvents, ['cancel', 'clear'])
  bootstrap.render()
  bootstrap.flushEffects()
  assert.deepEqual(bootstrap.queryEvents, ['cancel', 'clear'])
})

test('logout cancels pending queries and clears private query cache', async () => {
  const bootstrap = await createBootstrap()
  bootstrap.mount()
  await settle()
  bootstrap.state.clearSession()
  bootstrap.render()
  bootstrap.flushEffects()
  assert.deepEqual(bootstrap.queryEvents, ['cancel', 'clear'])
})

test('the first restored profile does not clear the query cache', async () => {
  const bootstrap = await createBootstrap({ initialState: { currentUser: null } })
  bootstrap.mount()
  await settle()
  bootstrap.render()
  bootstrap.flushEffects()
  assert.deepEqual(bootstrap.queryEvents, [])
})

for (const stage of ['refresh', 'profile']) {
  for (const status of [0, 500]) {
    test(`a ${stage} ${status || 'network error'} retains the existing session`, async () => {
      const fail = async () => { throw status ? new HttpApiError(status, 'SERVER_ERROR') : new Error('Network Error') }
      const bootstrap = await createBootstrap(stage === 'refresh' ? { refresh: fail } : { getMe: fail })
      const originalSession = authIdentity(bootstrap.state)
      bootstrap.mount()
      await settle()
      assert.deepEqual(authIdentity(bootstrap.state), originalSession)
      assert.equal(bootstrap.state.isInitializing, false)
      assert.equal(bootstrap.clears, 0)
    })
  }
}

for (const status of [401, 403]) {
  test(`an active profile ${status} clears its own invalid session`, async () => {
    const bootstrap = await createBootstrap({ getMe: async () => { throw new HttpApiError(status) } })
    bootstrap.mount()
    await settle()
    assert.equal(bootstrap.state.accessToken, null)
    assert.equal(bootstrap.state.currentUser, null)
    assert.equal(bootstrap.state.isAuthenticated, false)
    assert.equal(bootstrap.state.isInitializing, false)
    assert.equal(bootstrap.state.sessionVersion, 1)
    assert.equal(bootstrap.clears, 1)
  })
}

test('bootstrap preserves a suspension marker set by the API response', async () => {
  const bootstrap = await createBootstrap({ getMe: async () => {
    bootstrap.state.markSuspended()
    throw new HttpApiError(403, 'ACCOUNT_SUSPENDED')
  } })
  bootstrap.mount()
  await settle()
  assert.equal(bootstrap.state.suspensionDetected, true)
  assert.equal(bootstrap.state.accessToken, null)
  assert.equal(bootstrap.state.currentUser, null)
  assert.equal(bootstrap.state.sessionVersion, 1)
  assert.equal(bootstrap.state.isInitializing, false)
  assert.equal(bootstrap.clears, 0)
})

for (const [from, to, doctor] of [['NORMAL_USER', 'VERIFIED_DOCTOR', true], ['VERIFIED_DOCTOR', 'NORMAL_USER', false]]) {
  test(`a refreshed token role ${from} -> ${to} updates currentUser without logging out`, async () => {
    const bootstrap = await createBootstrap({
      initialState: { currentRole: from, currentUser: { ...userOne, role: from, verifiedDoctor: !doctor } },
      getMe: async () => ({ ...profileOne, verifiedDoctor: doctor }),
    })
    bootstrap.mount()
    await settle()
    bootstrap.queryEvents.length = 0
    // Giống refreshAccessToken: chỉ đổi token + role, giữ sessionVersion.
    bootstrap.state.setAccessToken('rotated-token', to, true)
    bootstrap.render()
    bootstrap.flushEffects()
    await settle()
    assert.equal(bootstrap.state.currentUser.role, to)
    assert.equal(bootstrap.state.currentUser.verifiedDoctor, doctor)
    assert.equal(bootstrap.state.isAuthenticated, true)
    assert.equal(bootstrap.clears, 0)
    assert.deepEqual(bootstrap.queryEvents, ['invalidate'])
  })
}

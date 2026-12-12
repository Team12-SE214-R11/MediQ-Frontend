import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { transformWithOxc } from 'vite'
import { safeLoginRedirect } from '../src/lib/auth-redirect.ts'

const source = await readFile(new URL('../src/pages/auth.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'auth.tsx', { jsx: { runtime: 'automatic' } })
const settle = () => new Promise((resolve) => setImmediate(resolve))

// Execute the real page handlers with a minimal hook runtime and controlled APIs/timers.
async function createPage(name, { query = '', api = {} } = {}) {
  const hooks = []
  let cursor = 0
  let effects = []
  let timerId = 0
  const timers = new Map()
  const toasts = []
  const navigations = []
  const state = { pending2FA: 'pending-challenge' }
  let remoteClears = 0
  const calls = []
  const action = { loading: false, error: null, run: async (fn) => {
    action.error = null
    try { return await fn() } catch (error) { action.error = error; return undefined }
  } }
  const react = {
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [hooks[index].value, (next) => { hooks[index].value = typeof next === 'function' ? next(hooks[index].value) : next }]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { current: initial }
      return hooks[index]
    },
    useEffect(effect, deps) {
      const index = cursor++
      const previous = hooks[index]
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        previous?.cleanup?.()
        hooks[index] = { deps }
        effects.push(() => { hooks[index].cleanup = effect(); return hooks[index].cleanup })
      }
    },
  }
  const ui = Object.fromEntries(['Button', 'ErrorBanner', 'IconButton', 'InfoBox', 'TextInput'].map((key) => [key, key]))
  const useStore = (select) => select(state)
  useStore.setState = (next) => Object.assign(state, next)
  const client = new Proxy({}, { get: (_, method) => async (...args) => {
    calls.push({ method, args })
    return api[method] ? api[method](...args) : { message: 'OK' }
  } })
  const dependencies = {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'lucide-react': Object.fromEntries(['AtSign', 'Check', 'Eye', 'EyeOff', 'Fingerprint', 'Info', 'MailCheck', 'ShieldCheck', 'X'].map((key) => [key, key])),
    'react-router': { Link: 'Link', useNavigate: () => (url) => navigations.push(url), useSearchParams: () => [new URLSearchParams(query)] },
    '../components/ui': { ...ui, toast: { success: (message) => toasts.push(message) }, useAction: () => action },
    '../lib/utils': { LIMITS: {}, cn: (...classes) => classes.join(' '), maskEmail: (email) => email, passwordChecks: () => ({ valid: true }) },
    '../mock/store': { useStore, clearRemoteSession: () => { remoteClears++ } },
    '../lib/api-client': { apiClient: client, fromBase64Url: () => {}, toBase64Url: () => {} },
    '../app/session': { applySession: () => {}, loadProfile: () => client.getMe() },
    '../lib/auth-redirect': { safeLoginRedirect },
  }
  const context = createContext({ setTimeout: (fn) => { timers.set(++timerId, fn); return timerId }, clearTimeout: (id) => timers.delete(id) })
  const module = new SourceTextModule(code, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  let tree
  function render() { cursor = 0; effects = []; tree = module.namespace[name](); return tree }
  function flushEffects({ replay = false } = {}) {
    const current = effects
    effects = []
    for (const effect of current) {
      const cleanup = effect()
      if (replay) { cleanup?.(); effect() }
    }
  }
  function find(predicate, node = tree) {
    return walk(node)
    function walk(node) {
      if (!node || typeof node !== 'object') return undefined
      if (Array.isArray(node)) return node.map(walk).find(Boolean)
      if (predicate(node)) return node
      return walk(node.props?.children)
    }
  }
  function tick(seconds) {
    for (let i = 0; i < seconds; i++) {
      const current = [...timers.values()]
      timers.clear()
      for (const fn of current) fn()
      render(); flushEffects()
    }
  }
  render()
  return { render, flushEffects, find, tick, calls, toasts, navigations, state, remoteClears: () => remoteClears }
}

test('email token verification survives StrictMode effect replay without consuming the token twice', async () => {
  const page = await createPage('VerifyPendingPage', { query: 'token=one-time-token&email=test%40example.com' })
  page.flushEffects({ replay: true })
  await settle()
  assert.equal(page.calls.filter(({ method }) => method === 'verifyEmail').length, 1)
  assert.deepEqual(page.navigations, ['/verify-email-success'])
})

for (const name of ['VerifyPendingPage', 'ForgotPasswordPage']) {
  test(`${name} only restarts resend countdown and reports success after API success`, async () => {
    let fail = false
    const transport = async () => { if (fail) throw new Error('Service unavailable'); return { message: 'OK' } }
    const page = await createPage(name, { query: 'email=test%40example.com', api: { resendVerification: transport, forgotPassword: transport } })
    page.flushEffects()
    if (name === 'ForgotPasswordPage') {
      page.find((node) => node.type === 'TextInput').props.onChange({ target: { value: 'test@example.com' } })
      page.render()
      await page.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
      page.render(); page.flushEffects()
    }
    page.tick(45)
    let button = page.find((node) => node.type === 'Button')
    assert.equal(button.props.disabled, false)
    fail = true
    button.props.onClick()
    await settle()
    page.render(); page.flushEffects()
    assert.equal(page.toasts.length, 0)
    assert.equal(page.find((node) => node.type === 'Button').props.disabled, false)
    assert.equal(page.find((node) => node.type === 'ErrorBanner').props.message, 'Service unavailable')
    fail = false
    page.find((node) => node.type === 'Button').props.onClick()
    await settle()
    page.render(); page.flushEffects()
    assert.equal(page.toasts.length, 1)
    assert.equal(page.find((node) => node.type === 'Button').props.disabled, true)
    assert.equal(page.find((node) => node.type === 'ErrorBanner'), undefined)
  })
}

test('2FA return-to-login clears pending state without calling authenticated logout', async () => {
  const page = await createPage('TwoFactorPage')
  page.flushEffects()
  page.find((node) => node.type === 'Link' && node.props.to === '/login').props.onClick()
  assert.equal(page.state.pending2FA, null)
  assert.equal(page.remoteClears(), 1)
  assert.equal(page.calls.filter(({ method }) => method === 'logout').length, 0)
})

for (const name of ['LoginPage', 'TwoFactorPage']) {
  test(`${name} preserves the local return path after successful authentication`, async () => {
    const target = '/articles/synthetic-id?tab=references#section-2'
    const session = async () => ({ role: 'NORMAL_USER' })
    const page = await createPage(name, { query: `redirect=${encodeURIComponent(target)}`, api: { login: session, verifyTwoFactor: session } })
    await page.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
    assert.deepEqual(page.navigations, [target])
  })

  test(`${name} refuses an external return URL after successful authentication`, async () => {
    const session = async () => ({ role: 'NORMAL_USER' })
    const page = await createPage(name, { query: 'redirect=https%3A%2F%2Foutside.example', api: { login: session, verifyTwoFactor: session } })
    await page.find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
    assert.deepEqual(page.navigations, ['/'])
  })
}

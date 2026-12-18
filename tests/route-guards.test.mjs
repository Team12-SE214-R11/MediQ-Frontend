import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import { transformWithOxc } from 'vite'
import { safeLoginRedirect } from '../src/lib/auth-redirect.ts'

const source = await readFile(new URL('../src/layouts.tsx', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'layouts.tsx', { jsx: { runtime: 'automatic' } })
const protectedContent = { type: 'protected-content', props: { children: 'Nội dung riêng tư' } }

async function renderGuard(name, { user = null, authenticated = !!user, initializing = false, suspensionDetected = false, suspendedUntil, location = {}, props = {}, events = [], enteredAsGuest = false } = {}) {
  const state = { currentUser: user, isAuthenticated: authenticated, isInitializing: initializing, suspensionDetected, suspendedUntil, clearSession: () => events.push('clear-session') }
  const dependencies = {
    react: { useState: (initial) => [typeof initial === 'function' ? enteredAsGuest : initial, () => {}], useRef: () => ({}), useEffect: () => {} },
    'react/jsx-runtime': { Fragment: 'Fragment', jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'react-router': {
      Link: 'Link', NavLink: 'NavLink', Navigate: 'Navigate', Outlet: 'Outlet',
      useLocation: () => ({ pathname: '/', search: '', hash: '', ...location }),
      useNavigate: () => (to, options) => events.push({ to, replace: options?.replace }), useSearchParams: () => [new URLSearchParams(location.search ?? 'redirect=https://outside.example')],
    },
    'lucide-react': Object.fromEntries(source.match(/import \{([\s\S]*?)\} from 'lucide-react'/)[1].split(',').map((name) => name.trim()).filter(Boolean).map((name) => [name, name])),
    './components/domain': { DoctorBadge: 'DoctorBadge' },
    './components/footer': { Footer: 'Footer' },
    './components/ui': Object.fromEntries(['Avatar', 'Button', 'Drawer', 'ErrorBanner', 'IconButton', 'Modal', 'SkeletonList'].map((name) => [name, name])),
    './features/notifications/NotificationItem': { NotificationItem: 'NotificationItem' },
    './features/notifications/notification-utils': { formatUnreadBadge: (count) => (count > 0 ? String(count) : '') },
    './hooks/useNotifications': {
      useMarkAllNotificationsRead: () => ({ mutate: () => {}, isPending: false }),
      useNotificationDropdown: () => ({ data: { items: [] }, isLoading: false, isError: false }),
      useUnreadNotificationCount: () => ({ data: { unreadCount: 0 } }),
    },
    './lib/utils': { cn: (...values) => values.filter(Boolean).join(' '), formatDate: (value) => value },
    './lib/auth-redirect': { safeLoginRedirect },
    './mock/store': { api: {}, useDb: () => ({}), useStore: () => null, clearRemoteSession: () => events.push('clear-remote-session'), useCurrentUser: () => { throw new Error('Guard must not trust the persisted prototype account') } },
    './lib/api-client': { apiClient: { logout: async () => events.push('server-logout') } },
    './store/auth': { useAuthStore: (selector) => selector(state) },
    './hooks/use-admin': { useDashboard: () => ({ data: null }) },
  }
  const context = createContext({})
  const module = new SourceTextModule(code, { context })
  await module.link((specifier) => {
    const exports = dependencies[specifier]
    assert.ok(exports, `Unexpected import: ${specifier}`)
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
    }, { context })
  })
  await module.evaluate()
  let element = module.namespace[name]({ children: protectedContent, ...props })
  while (typeof element?.type === 'function') element = element.type(element.props)
  return element
}

const normal = { id: 'synthetic-user', role: 'NORMAL_USER', status: 'ACTIVE' }
const doctor = { ...normal, role: 'VERIFIED_DOCTOR' }
const admin = { ...normal, role: 'ADMIN' }
const suspended = { ...normal, status: 'SUSPENDED' }

for (const name of ['RequireAuth', 'RequireRole', 'GuestOnly', 'SuspendedPage']) {
  test(`${name} waits for session restoration before redirecting or exposing content`, async () => {
    const result = await renderGuard(name, { initializing: true, props: { roles: ['ADMIN'] } })
    assert.equal(result.type, 'div')
    assert.equal(result.props.role, 'status')
  })
  test(`${name} waits for bootstrap even when a suspension response has already arrived`, async () => {
    const result = await renderGuard(name, { initializing: true, suspensionDetected: true, props: { roles: ['ADMIN'] } })
    assert.equal(result.props.role, 'status')
  })
}

test('anonymous requests preserve pathname, query and hash for login', async () => {
  const result = await renderGuard('RequireAuth', { location: { pathname: '/articles/medical-article', search: '?tab=references', hash: '#section-2' } })
  assert.equal(result.type, 'Navigate')
  assert.equal(result.props.to, '/login?redirect=%2Farticles%2Fmedical-article%3Ftab%3Dreferences%23section-2')
  assert.equal(result.props.replace, true)
})

test('a stale profile with no authenticated session cannot open private content', async () => {
  const result = await renderGuard('RequireAuth', { user: admin, authenticated: false })
  assert.equal(result.props.to, '/login?redirect=%2F')
})

test('an authenticated session uses its current profile rather than the prototype store', async () => {
  assert.equal(await renderGuard('RequireAuth', { user: normal }), protectedContent)
})

for (const name of ['RequireAuth', 'RequireRole', 'GuestOnly']) {
  test(`${name} sends suspended accounts to their notice before checking roles`, async () => {
    const result = await renderGuard(name, { user: suspended, props: { roles: ['ADMIN'] } })
    assert.equal(result.props.to, '/suspended')
  })
  test(`${name} preserves an explicit server suspension after credentials are cleared`, async () => {
    const result = await renderGuard(name, { suspensionDetected: true, props: { roles: ['ADMIN'] } })
    assert.equal(result.type, 'Navigate')
    assert.equal(result.props.to, '/suspended')
  })
}

for (const user of [normal, doctor]) {
  test(`${user.role} cannot open administration`, async () => {
    const result = await renderGuard('RequireRole', { user, props: { roles: ['ADMIN'] } })
    assert.equal(result.props.to, '/403')
  })
}

test('ADMIN can open administration', async () => {
  assert.equal(await renderGuard('RequireRole', { user: admin, props: { roles: ['ADMIN'] } }), protectedContent)
})

test('only a verified doctor can open article creation', async () => {
  assert.equal(await renderGuard('RequireRole', { user: doctor, props: { roles: ['VERIFIED_DOCTOR'] } }), protectedContent)
  for (const user of [normal, admin]) assert.equal((await renderGuard('RequireRole', { user, props: { roles: ['VERIFIED_DOCTOR'] } })).props.to, '/403')
})

test('ADMIN is redirected away from member-only feeds under BR-03', async () => {
  const result = await renderGuard('RequireAuth', { user: admin, props: { memberOnly: true } })
  assert.equal(result.props.to, '/admin')
})

test('GuestOnly routes existing sessions to their role home regardless of the redirect query', async () => {
  for (const user of [normal, doctor]) assert.equal((await renderGuard('GuestOnly', { user })).props.to, '/')
  assert.equal((await renderGuard('GuestOnly', { user: admin })).props.to, '/admin')
  assert.equal(await renderGuard('GuestOnly'), protectedContent)
})

test('GuestOnly preserves the login return path when a guest becomes authenticated', async () => {
  const target = '/profile/saved?view=all#saved'
  for (const user of [normal, doctor]) {
    const result = await renderGuard('GuestOnly', { user, enteredAsGuest: true, location: { search: `?redirect=${encodeURIComponent(target)}` } })
    assert.equal(result.props.to, target)
    assert.equal(result.props.replace, true)
  }
  assert.equal((await renderGuard('GuestOnly', { user: admin, enteredAsGuest: true, location: { search: `?redirect=${encodeURIComponent(target)}` } })).props.to, '/admin')
  assert.equal((await renderGuard('GuestOnly', { user: normal, enteredAsGuest: true })).props.to, '/')
})

test('SuspendedPage displays the real suspended session without a redirect loop', async () => {
  const result = await renderGuard('SuspendedPage', { user: suspended })
  assert.equal(result.type, 'div')
  assert.match(JSON.stringify(result), /Tài khoản của bạn đang bị tạm khoá/)
})

test('SuspendedPage sends active and anonymous accounts to the appropriate destination', async () => {
  assert.equal((await renderGuard('SuspendedPage')).props.to, '/login')
  assert.equal((await renderGuard('SuspendedPage', { user: normal })).props.to, '/')
  assert.equal((await renderGuard('SuspendedPage', { user: admin })).props.to, '/admin')
})

test('SuspendedPage displays an explicit server suspension without a loaded profile', async () => {
  const result = await renderGuard('SuspendedPage', { suspensionDetected: true })
  assert.equal(result.type, 'div')
  assert.match(JSON.stringify(result), /Tài khoản của bạn đang bị tạm khoá/)
})

test('SuspendedPage displays the API deadline in GMT+7 even after the profile has been cleared', async () => {
  const result = await renderGuard('SuspendedPage', { suspensionDetected: true, suspendedUntil: '2026-12-10T06:30:00Z' })
  const text = JSON.stringify(result)
  assert.match(text, /10\/12\/2026/)
  assert.match(text, /13:30/)
  assert.match(text, /GMT\+7/)
  assert.doesNotMatch(text, /chưa cung cấp thời hạn/)
})

test('SuspendedPage distinguishes indefinite suspension from an unavailable deadline', async () => {
  const indefinite = await renderGuard('SuspendedPage', { suspensionDetected: true, suspendedUntil: null })
  assert.match(JSON.stringify(indefinite), /vô thời hạn/)
  for (const suspendedUntil of [undefined, 'invalid-date']) {
    const unknown = JSON.stringify(await renderGuard('SuspendedPage', { suspensionDetected: true, suspendedUntil }))
    assert.match(unknown, /chưa cung cấp thời hạn/)
    assert.doesNotMatch(unknown, /vô thời hạn|Invalid Date/)
  }
})

test('marker-only suspension can return to login without calling authenticated logout', async () => {
  const events = []
  const result = await renderGuard('SuspendedPage', { suspensionDetected: true, events })
  function findButton(node) {
    if (!node || typeof node !== 'object') return undefined
    if (Array.isArray(node)) return node.map(findButton).find(Boolean)
    if (node.type === 'Button') return node
    return findButton(node.props?.children)
  }
  const button = findButton(result)
  assert.equal(button.props.children, 'Quay lại đăng nhập')
  button.props.onClick()
  assert.deepEqual(events, ['clear-session', 'clear-remote-session', { to: '/login', replace: true }])
})

test('login return links keep valid local paths including query and anchor', () => {
  assert.equal(safeLoginRedirect('/articles/synthetic-id?tab=references#section-2'), '/articles/synthetic-id?tab=references#section-2')
  assert.equal(safeLoginRedirect('/profile/saved'), '/profile/saved')
})

test('login return links reject external URLs, backslashes, control characters and auth loops', () => {
  for (const target of [null, undefined, '', 'https://outside.example', '//outside.example', '/\\outside.example', 'javascript:alert(1)', '/articles\n/secret', '/login?redirect=/login', '/login/2fa', '/register', '/suspended', '/verify-email', '/forgot-password', '/LOGIN', '/%6Cogin', '/articles/../login']) {
    assert.equal(safeLoginRedirect(target), '/', `Unsafe target: ${JSON.stringify(target)}`)
  }
})

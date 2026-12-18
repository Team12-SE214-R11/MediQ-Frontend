import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import { test } from 'node:test'
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm'
import axios, { AxiosError } from 'axios'

// Run: node --experimental-vm-modules --test tests/sprint3-notifications-and-reports.test.mjs
const apiClientSource = stripTypeScriptTypes(await readFile(new URL('../src/lib/api-client.ts', import.meta.url), 'utf8'))
const utilsSource = stripTypeScriptTypes(await readFile(new URL('../src/lib/utils.ts', import.meta.url), 'utf8'))
const notificationUtilsSource = stripTypeScriptTypes(
  await readFile(new URL('../src/features/notifications/notification-utils.ts', import.meta.url), 'utf8'),
)
const reportUtilsSource = stripTypeScriptTypes(
  await readFile(new URL('../src/features/reports/report-utils.ts', import.meta.url), 'utf8'),
)

async function loadModules(transport) {
  const state = {
    accessToken: 'token-1',
    currentRole: 'NORMAL_USER',
    currentUser: { id: 'user-1', status: 'ACTIVE', role: 'NORMAL_USER' },
    isAuthenticated: true,
    setAccessToken(token, role) {
      this.accessToken = token
      if (role) this.currentRole = role
      this.isAuthenticated = Boolean(token)
    },
    clearSession() {
      this.accessToken = null
      this.currentRole = null
      this.currentUser = null
      this.isAuthenticated = false
    },
  }
  const requests = []
  const context = createContext({ Error })

  const utilsModule = new SourceTextModule(utilsSource, { context })
  await utilsModule.link(() => {
    throw new Error('Unexpected import in utils.ts')
  })
  await utilsModule.evaluate()

  const apiDeps = {
    axios: {
      default: {
        create(options) {
          const instance = axios.create(options)
          instance.defaults.adapter = async (config) => {
            requests.push(config)
            return transport(config)
          }
          return instance
        },
      },
      AxiosError,
    },
    '../store/auth': { useAuthStore: { getState: () => state } },
    '../mock/store': { clearRemoteSession: () => {} },
  }

  const apiModule = new SourceTextModule(apiClientSource, {
    context,
    initializeImportMeta(meta) {
      meta.env = {}
    },
  })
  await apiModule.link((specifier) => {
    const exports = apiDeps[specifier]
    assert.ok(exports, `Unexpected import in api-client.ts: ${specifier}`)
    return new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
      },
      { context },
    )
  })
  await apiModule.evaluate()

  const notificationModule = new SourceTextModule(notificationUtilsSource, { context })
  await notificationModule.link(() => {
    throw new Error('Unexpected import in notification-utils.ts')
  })
  await notificationModule.evaluate()

  const reportDeps = {
    '../../api/client': { HttpApiError: apiModule.namespace.HttpApiError },
    '../../lib/utils': utilsModule.namespace,
  }
  const reportModule = new SourceTextModule(reportUtilsSource, { context })
  await reportModule.link((specifier) => {
    const exports = reportDeps[specifier]
    assert.ok(exports, `Unexpected import in report-utils.ts: ${specifier}`)
    return new SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [k, v] of Object.entries(exports)) this.setExport(k, v)
      },
      { context },
    )
  })
  await reportModule.evaluate()

  return {
    api: apiModule.namespace.apiClient,
    HttpApiError: apiModule.namespace.HttpApiError,
    requests,
    notifications: notificationModule.namespace,
    reports: reportModule.namespace,
  }
}

const okResponse = (config, data, status = 200) => ({
  data,
  status,
  statusText: 'OK',
  headers: {},
  config,
})

const plain = (value) => JSON.parse(JSON.stringify(value))

test('Notifications and Reports OpenAPI endpoints hit expected routes, params, and payloads', async () => {
  const { api, requests } = await loadModules(async (config) => {
    if (config.url === '/notifications') {
      return okResponse(config, { items: [], size: 5, nextCursor: null, hasMore: false })
    }
    if (config.url === '/notifications/unread-count') {
      return okResponse(config, { unreadCount: 3 })
    }
    if (config.url === '/notifications/ntf%2F1/read') {
      return okResponse(config, { id: 'ntf/1', status: 'READ', readAt: '2026-12-14T08:00:00Z' })
    }
    if (config.url === '/notifications/read-all') {
      return okResponse(config, { updatedCount: 3, readAt: '2026-12-14T08:01:00Z' })
    }
    if (config.url === '/reports') {
      return okResponse(
        config,
        {
          id: 'rep-1',
          targetType: 'QUESTION',
          targetId: 'q-1',
          reason: '[Spam / Quảng cáo] Nội dung spam',
          status: 'PENDING',
          createdAt: '2026-12-14T08:02:00Z',
        },
        201,
      )
    }
    throw new Error(`Unexpected request: ${config.method} ${config.url}`)
  })

  const list = await api.listNotifications({ status: 'UNREAD', size: 5, cursor: 'cur-1' })
  assert.equal(list.size, 5)

  const unread = await api.getUnreadNotificationCount()
  assert.equal(unread.unreadCount, 3)

  const marked = await api.markNotificationAsRead('ntf/1')
  assert.equal(marked.status, 'READ')

  const markedAll = await api.markAllNotificationsAsRead()
  assert.equal(markedAll.updatedCount, 3)

  const report = await api.submitReport({
    targetType: 'QUESTION',
    targetId: 'q-1',
    reason: '[Spam / Quảng cáo] Nội dung spam',
  })
  assert.equal(report.status, 'PENDING')

  assert.deepEqual(
    requests.map((r) => `${r.method.toUpperCase()} ${r.url}`),
    [
      'GET /notifications',
      'GET /notifications/unread-count',
      'PATCH /notifications/ntf%2F1/read',
      'POST /notifications/read-all',
      'POST /reports',
    ],
  )
  assert.deepEqual(plain(requests[0].params), { status: 'UNREAD', size: 5, cursor: 'cur-1' })
  assert.deepEqual(JSON.parse(requests[4].data), {
    targetType: 'QUESTION',
    targetId: 'q-1',
    reason: '[Spam / Quảng cáo] Nội dung spam',
  })
})

test('notification-utils formats unread badge, resolves all target types, and patches pages accurately', async () => {
  const { notifications } = await loadModules(async () => {
    throw new Error('No HTTP expected')
  })

  assert.equal(notifications.NOTIFICATION_POLL_INTERVAL_MS, 35_000)
  assert.equal(notifications.NOTIFICATION_POLL_INTERVAL_MS >= 30_000, true)
  assert.equal(notifications.NOTIFICATION_POLL_INTERVAL_MS <= 60_000, true)

  assert.equal(notifications.formatUnreadBadge(0), '')
  assert.equal(notifications.formatUnreadBadge(-2), '')
  assert.equal(notifications.formatUnreadBadge(5), '5')
  assert.equal(notifications.formatUnreadBadge(99), '99')
  assert.equal(notifications.formatUnreadBadge(120), '99+')

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_ON_QUESTION',
        target: { targetType: 'QUESTION', targetId: 'q-1', rootType: null, rootId: null, contentAvailable: false },
      }),
    ),
    { available: false, path: null },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_ON_QUESTION',
        target: { targetType: 'QUESTION', targetId: 'q-1', rootType: null, rootId: null, contentAvailable: true },
      }),
    ),
    { available: true, path: '/questions/q-1' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_ON_ARTICLE',
        target: { targetType: 'ARTICLE', targetId: 'a-1', rootType: null, rootId: null, contentAvailable: true },
      }),
    ),
    { available: true, path: '/articles/a-1' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_REPLY',
        target: { targetType: 'COMMENT', targetId: 'c-1', rootType: 'QUESTION', rootId: 'q-9', contentAvailable: true },
      }),
    ),
    { available: true, path: '/questions/q-9#comment-c-1' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_REPLY',
        target: { targetType: 'COMMENT', targetId: 'c-2', rootType: 'ARTICLE', rootId: 'a-9', contentAvailable: true },
      }),
    ),
    { available: true, path: '/articles/a-9#comment-c-2' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'COMMENT_REPLY',
        target: { targetType: 'COMMENT', targetId: 'c-3', rootType: null, rootId: null, contentAvailable: true },
      }),
    ),
    { available: true, path: null },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget({
        type: 'VERIFICATION_APPROVED',
        target: { targetType: 'VERIFICATION', targetId: 'v-1', rootType: null, rootId: null, contentAvailable: true },
      }),
    ),
    { available: true, path: '/doctor-verification/status' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget(
        {
          type: 'REPORT_AGAINST_YOU_RESOLVED',
          target: { targetType: 'ACCOUNT', targetId: 'user-1', rootType: null, rootId: null, contentAvailable: true },
        },
        'user-1',
      ),
    ),
    { available: true, path: '/profile' },
  )

  assert.deepStrictEqual(
    plain(
      notifications.resolveNotificationTarget(
        {
          type: 'REPORT_RESOLVED',
          target: { targetType: 'ACCOUNT', targetId: 'user-2', rootType: null, rootId: null, contentAvailable: true },
        },
        'user-1',
      ),
    ),
    { available: true, path: null },
  )

  const page = {
    items: [
      { id: 'n-1', status: 'UNREAD', readAt: null },
      { id: 'n-2', status: 'READ', readAt: '2026-12-14T00:00:00Z' },
    ],
    size: 20,
    nextCursor: 'cur-2',
    hasMore: true,
  }

  const readOneAllTab = notifications.markItemReadInPage(page, 'n-1', '2026-12-14T09:00:00Z', false)
  assert.equal(readOneAllTab.items[0].status, 'READ')
  assert.equal(readOneAllTab.items[0].readAt, '2026-12-14T09:00:00Z')
  assert.equal(readOneAllTab.items[1].readAt, '2026-12-14T00:00:00Z')

  const readOneUnreadTab = notifications.markItemReadInPage(page, 'n-1', '2026-12-14T09:00:00Z', true)
  assert.deepStrictEqual(
    plain(readOneUnreadTab.items.map((x) => x.id)),
    ['n-2'],
  )

  const readAllAllTab = notifications.markAllReadInPage(page, '2026-12-14T09:05:00Z', false)
  assert.equal(readAllAllTab.items[0].status, 'READ')
  assert.equal(readAllAllTab.items[1].readAt, '2026-12-14T00:00:00Z')

  const readAllUnreadTab = notifications.markAllReadInPage(page, '2026-12-14T09:05:00Z', true)
  assert.deepStrictEqual(plain(readAllUnreadTab), { items: [], size: 20, nextCursor: null, hasMore: false })
})

test('report-utils validates reasons, normalizes targets, and maps HTTP errors accurately', async () => {
  const { reports, HttpApiError } = await loadModules(async () => {
    throw new Error('No HTTP expected')
  })

  assert.deepStrictEqual(plain(reports.REPORT_REASONS), [
    'Spam / Quảng cáo',
    'Sai lệch y khoa nguy hiểm',
    'Xúc phạm / Quấy rối',
    'Khác',
  ])

  assert.equal(reports.normalizeReportTargetType('question'), 'QUESTION')
  assert.equal(reports.normalizeReportTargetType('QUESTION'), 'QUESTION')
  assert.equal(reports.normalizeReportTargetType('article'), 'ARTICLE')
  assert.equal(reports.normalizeReportTargetType('comment'), 'COMMENT')
  assert.equal(reports.normalizeReportTargetType('account'), 'ACCOUNT')

  assert.deepStrictEqual(plain(reports.composeReportReason('Spam / Quảng cáo', '   ')), {
    reason: 'Spam / Quảng cáo',
    error: null,
  })
  assert.deepStrictEqual(plain(reports.composeReportReason('Sai lệch y khoa nguy hiểm', '  Khuyên uống thuốc sai  ')), {
    reason: '[Sai lệch y khoa nguy hiểm] Khuyên uống thuốc sai',
    error: null,
  })

  const otherEmpty = reports.composeReportReason('Khác', '   ')
  assert.equal(otherEmpty.reason, '')
  assert.ok(otherEmpty.error)

  const tooLong = reports.composeReportReason('Spam / Quảng cáo', 'a'.repeat(1000))
  assert.ok(tooLong.error)

  const err422Field = new HttpApiError(422, 'Validation failed', 'VALIDATION_FAILED', [
    { field: 'reason', code: 'REASON_REQUIRED', message: 'Lý do báo cáo không được để trống' },
  ])
  assert.deepStrictEqual(plain(reports.mapReportError(err422Field)), {
    reasonError: 'Lý do báo cáo không được để trống',
    banner: null,
  })

  const err422Generic = new HttpApiError(422, 'Dữ liệu không hợp lệ', 'VALIDATION_FAILED', [])
  assert.deepStrictEqual(plain(reports.mapReportError(err422Generic)), {
    reasonError: null,
    banner: 'Dữ liệu không hợp lệ',
  })

  const err409 = new HttpApiError(409, 'Bạn đã báo cáo nội dung này rồi', 'DUPLICATE_REPORT')
  assert.deepStrictEqual(plain(reports.mapReportError(err409)), {
    reasonError: null,
    banner: 'Bạn đã báo cáo nội dung này rồi',
  })

  const err403 = new HttpApiError(403, 'Không thể tự báo cáo', 'SELF_REPORT_NOT_ALLOWED')
  assert.deepStrictEqual(plain(reports.mapReportError(err403)), {
    reasonError: null,
    banner: 'Không thể tự báo cáo',
  })

  const err404 = new HttpApiError(404, '', 'NOT_FOUND')
  assert.match(reports.mapReportError(err404).banner, /không còn tồn tại/)

  assert.deepStrictEqual(plain(reports.mapReportError(new Error('Network down'))), {
    reasonError: null,
    banner: 'Network down',
  })
})
